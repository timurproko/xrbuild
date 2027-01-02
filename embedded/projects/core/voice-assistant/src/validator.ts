import type { Ambiguity, CheckedAction, CheckResult, ControlAction, ControlOption, RawCall, Refusal, RefusalCode, VoiceControl, VoiceAction } from './types.ts';
import type { VoiceRegistry } from './registry.ts';
import { AMOUNT_SHARE, AMOUNTS, DIRECTIONS, FUNCTION_KIND, POINTER_WORD, RECENT_WORD } from './vocabulary.ts';

/** Case, accents and punctuation do not tell two names apart: "Gift wrap", "gift-wrap" and "Gift Wrap" are one name. */
export const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const named = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

type Found = { control: VoiceControl } | { refusal: Refusal } | { ambiguity: Ambiguity };

/**
 * The deterministic check between the model and the app. Whatever the model wrote, an action runs only when its function
 * exists, its control is on screen, enabled and of the right kind, and its values are inside what the control accepts.
 * Nothing here calls the model or reads the page; the same calls on the same screen always give the same answer.
 */
export function checkCalls(calls: readonly RawCall[], registry: VoiceRegistry, origin: 'rules' | 'model' = 'rules'): CheckResult {
  const actions: CheckedAction[] = [], refused: Refusal[] = [], ambiguous: Ambiguity[] = [];
  const visible = registry.allControls().filter(control => control.read().visible);
  const refuse = (call: RawCall, code: RefusalCode, reason: string) => refused.push({ call, code, reason });
  // While a window is open only its controls take voice; what stands behind it does not react.
  const window = registry.openWindow();
  // What cannot be taken back runs only on its own words, which the rules read; the model's guess never runs it.
  const guarded = (call: RawCall, what: { guarded?: boolean }, name: string) => {
    if (origin !== 'model' || !what.guarded) return false;
    refuse(call, 'guarded', `Say "${name}" to do that`);
    return true;
  };

  const find = (call: RawCall, kinds: readonly VoiceControl['kind'][]): Found => {
    const kind = kinds[0], fits = (control: VoiceControl) => kinds.includes(control.kind);
    const ref = call.args.control;
    const pool = visible.filter(fits);
    if (!named(ref)) return { refusal: { call, code: 'missing-argument', reason: 'No control was named' } };
    const word = normalize(ref);
    if (word === POINTER_WORD || word === 'hovered') {
      const hovered = visible.find(control => control.read().hover);
      if (!hovered) return { refusal: { call, code: 'unknown-control', reason: 'Nothing is under the pointer' } };
      return fits(hovered) ? { control: hovered } : { refusal: { call, code: 'wrong-kind', reason: `${hovered.label} is a ${hovered.kind}, which ${call.name} does not work on` } };
    }
    if (word === RECENT_WORD || word === 'recent' || word === 'it') {
      const recent = registry.recent ? visible.find(control => control.id === registry.recent) : undefined;
      if (!recent) return { refusal: { call, code: 'unknown-control', reason: 'Nothing was changed yet' } };
      return fits(recent) ? { control: recent } : { refusal: { call, code: 'wrong-kind', reason: `${recent.label} is a ${recent.kind}, which ${call.name} does not work on` } };
    }
    const exact = registry.control(ref);
    if (exact) {
      if (!exact.read().visible) return { refusal: { call, code: 'not-visible', reason: `${exact.label} is not on screen` } };
      return fits(exact) ? { control: exact } : { refusal: { call, code: 'wrong-kind', reason: `${exact.label} is a ${exact.kind}, which ${call.name} does not work on` } };
    }
    const byName = pool.filter(control => [control.id, control.label, ...(control.aliases ?? [])].some(name => normalize(name) === word));
    const loose = byName.length ? byName : pool.filter(control => [control.label, ...(control.aliases ?? [])].some(name => normalize(name).includes(word) || word.includes(normalize(name))));
    if (loose.length === 1) return { control: loose[0] };
    if (loose.length > 1) return { ambiguity: { call, question: `Which one: ${loose.map(control => control.label).join(', ')}?`, candidates: loose.map(control => ({ id: control.id, label: control.label })) } };
    return { refusal: { call, code: 'unknown-control', reason: `No ${kind} called "${ref}" is on screen` } };
  };

  /** Finds the option a choice offers for what was said: its value, its label or any alias. */
  const optionOf = (control: VoiceControl, said: unknown): ControlOption | undefined => {
    if (!named(said) && typeof said !== 'number') return undefined;
    const word = normalize(String(said));
    return control.options?.find(option => [option.value, option.label, ...(option.aliases ?? [])].some(name => normalize(name) === word));
  };

  const ready = (call: RawCall, control: VoiceControl) => {
    const state = control.read();
    if (!state.enabled) { refuse(call, 'disabled', state.why ?? `${control.label} is turned off right now`); return null; }
    return state;
  };

  const one = (call: RawCall) => {
    const { name } = call;
    if (name === 'undo') { actions.push({ kind: 'undo', call }); return; }
    const custom = registry.action(name);
    if (custom) {
      if (window) return refuse(call, 'behind-window', 'Close the open window first');
      if (guarded(call, custom, custom.aliases?.[0] ?? custom.id.replace(/_/g, ' '))) return;
      return customAction(call, custom);
    }
    const kind = FUNCTION_KIND[name];
    if (!kind) return refuse(call, 'unknown-function', `"${name}" is not something this app understands`);
    let found = find(call, Array.isArray(kind) ? kind : [kind]);
    // A choice named only by its option ("gold"), or by the wrong choice, is the choice that offers that option, when exactly one does.
    if (name === 'choose') {
      const picked = 'control' in found ? found.control : undefined;
      if (!picked || !optionOf(picked, call.args.option)) {
        const owners = visible.filter(control => control.kind === 'choice' && optionOf(control, call.args.option));
        if (owners.length === 1) found = { control: owners[0] };
        else if (owners.length > 1 && !picked) found = { ambiguity: { call, question: `Which one: ${owners.map(control => control.label).join(', ')}?`, candidates: owners.map(control => ({ id: control.id, label: control.label })) } };
      }
    }
    if ('refusal' in found) { refused.push(found.refusal); return; }
    if ('ambiguity' in found) { ambiguous.push(found.ambiguity); return; }
    const { control } = found;
    if (window && !window.includes(control)) return refuse(call, 'behind-window', `${control.label} is behind the open window`);
    if (guarded(call, control, control.label)) return;
    const state = ready(call, control);
    if (!state) return;
    const push = (action: ControlAction) => actions.push({ kind: 'control', control, action, call });
    switch (name) {
      case 'press': {
        // A button that moves the app on needs every required text field filled: what is missing is said, and the fields are marked.
        const missing = control.submit ? visible.filter(field => field.kind === 'text' && field.required && field.read().enabled && !String(field.read().value ?? '').trim()) : [];
        if (missing.length) { refused.push({ call, code: 'missing-required', reason: `${missing.map(field => field.label).join(' and ')} ${missing.length > 1 ? 'are' : 'is'} needed`, missing: missing.map(field => field.id) }); return; }
        return push({ type: 'activate' });
      }
      case 'open': return push({ type: 'open' });
      case 'close': return push({ type: 'close' });
      case 'switch': {
        const wanted = String(call.args.state ?? 'toggle').toLowerCase();
        if (wanted === 'toggle') return push({ type: 'toggle', on: state.value !== true });
        if (wanted === 'on' || wanted === 'off') return push({ type: 'toggle', on: wanted === 'on' });
        return refuse(call, 'bad-value', `"${wanted}" is not on or off`);
      }
      case 'choose': {
        // The choice is clear and its value is not: the person is asked which of its options.
        if (!named(call.args.option) && control.options?.length) {
          const labels = control.options.map(option => option.label);
          ambiguous.push({ call, question: `Which ${control.label}: ${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]}?`, fills: 'option',
            candidates: control.options.map(option => ({ id: option.value, label: option.label, aliases: option.aliases })) });
          return;
        }
        const option = optionOf(control, call.args.option);
        if (!option) return refuse(call, 'unknown-option', `${control.label} has no option "${call.args.option}"; it offers ${control.options?.map(o => o.label).join(', ')}`);
        return push({ type: 'choose', option: option.value });
      }
      case 'fill': {
        const text = call.args.text;
        if (text === '' && call.args.clear === true) return push({ type: 'fill', text: '' });
        if (typeof text !== 'string' || !text.trim()) return refuse(call, 'missing-argument', 'There was nothing to write');
        return push({ type: 'fill', text: text.trim() });
      }
      case 'set_value': case 'change_value': return numeric(call, control, state.value);
    }
  };

  const numeric = (call: RawCall, control: VoiceControl, current: unknown) => {
    const range = control.range ?? { min: 0, max: 1 };
    const snap = (value: number) => range.step ? Math.round((value - range.min) / range.step) * range.step + range.min : value;
    const unit = range.unit ? ` ${range.unit}` : '';
    let value: number;
    if (call.name === 'set_value') {
      const raw = call.args.value;
      if (raw === undefined) return refuse(call, 'missing-argument', `Say a number for ${control.label}, ${range.min} to ${range.max}`);
      value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw.replace(',', '.')) : NaN;
      if (!Number.isFinite(value)) return refuse(call, 'bad-value', `"${String(raw)}" is not a number`);
      // The limit said plainly, as the person would read it on the control.
      if (value > range.max) return refuse(call, 'out-of-range', `${control.label} goes up to ${range.max}${unit}`);
      if (value < range.min) return refuse(call, 'out-of-range', `${control.label} goes down to ${range.min}`);
    } else {
      const direction = String(call.args.direction ?? '').toLowerCase(), amount = String(call.args.amount ?? 'medium').toLowerCase();
      if (!(DIRECTIONS as readonly string[]).includes(direction)) return refuse(call, 'bad-value', `"${direction}" is not up or down`);
      if (!(AMOUNTS as readonly string[]).includes(amount)) return refuse(call, 'bad-value', `"${amount}" is not small, medium or large`);
      if (typeof current !== 'number') return refuse(call, 'bad-value', `${control.label} has no value to change`);
      const step = range.step ?? (range.max - range.min) / 100;
      const change = range.nudge && call.args.amount === undefined ? range.nudge : Math.max(step, snap(AMOUNT_SHARE[amount as typeof AMOUNTS[number]] * (range.max - range.min) + range.min) - range.min);
      value = Math.min(range.max, Math.max(range.min, current + (direction === 'up' ? change : -change)));
    }
    value = Number(snap(value).toFixed(6));
    actions.push({ kind: 'control', control, action: { type: 'set', value }, call });
  };

  const customAction = (call: RawCall, action: VoiceAction) => {
    const args: Record<string, string | number> = {};
    for (const [key, parameter] of Object.entries(action.parameters ?? {})) {
      const raw = call.args[key];
      if (raw === undefined || raw === '') return refuse(call, 'missing-argument', `${action.id} needs ${key}`);
      if (parameter.type === 'number') {
        const value = typeof raw === 'number' ? raw : Number(raw);
        if (!Number.isFinite(value)) return refuse(call, 'bad-value', `${key} must be a number`);
        args[key] = value;
      } else {
        const text = String(raw);
        const choice = parameter.enum?.find(allowed => normalize(allowed) === normalize(text));
        if (parameter.enum && !choice) return refuse(call, 'bad-value', `${key} must be one of ${parameter.enum.join(', ')}`);
        args[key] = choice ?? text;
      }
    }
    actions.push({ kind: 'custom', action, args, call });
  };

  // A small model sometimes writes the same call twice in a row; the second one would only repeat the first.
  const seen = new Set<string>();
  for (const call of calls) {
    const key = JSON.stringify([call.name, call.args]);
    if (!seen.has(key)) { seen.add(key); one(call); }
  }
  return { actions, refused, ambiguous };
}

/** What a checked action does, in the words the person sees in a result, a proposal or the history. */
export function describe(action: CheckedAction): string {
  if (action.kind === 'undo') return 'Undo the last change';
  if (action.kind === 'custom') return `${action.action.id.replace(/_/g, ' ')}${Object.keys(action.args).length ? ` (${Object.values(action.args).join(', ')})` : ''}`;
  const { control, action: what } = action;
  switch (what.type) {
    case 'activate': return `Press ${control.label}`;
    case 'open': return `Open ${control.label}`;
    case 'close': return `Close ${control.label}`;
    case 'toggle': return `Turn ${control.label} ${what.on ? 'on' : 'off'}`;
    case 'choose': return `${control.label}: ${control.options?.find(option => option.value === what.option)?.label ?? what.option}`;
    case 'set': return `${control.label}: ${what.value}${control.range?.unit ? ` ${control.range.unit}` : ''}`;
    case 'fill': return what.text ? `Write "${what.text}" in ${control.label}` : `Clear ${control.label}`;
  }
}
