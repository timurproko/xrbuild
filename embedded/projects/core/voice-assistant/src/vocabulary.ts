import type { ControlKind, RawCall, ToolDeclaration, VoiceAction, VoiceContext } from './types.ts';

/** Which kinds of control each generic function answers to. The check refuses a call to the wrong kind. */
export const FUNCTION_KIND: Record<string, ControlKind | readonly ControlKind[]> = {
  press: 'button', set_value: 'slider', change_value: 'slider', choose: 'choice', switch: 'toggle', open: ['dialog', 'text'], close: ['dialog', 'text'], fill: 'text',
};
export const BUILT_IN_FUNCTIONS = [...Object.keys(FUNCTION_KIND), 'undo'];

/** Words a call may use for a control it cannot name: the one the pointer is on, and the one last changed. */
export const POINTER_WORD = 'pointer';
export const RECENT_WORD = 'last';

export const DIRECTIONS = ['up', 'down'] as const;
export const AMOUNTS = ['small', 'medium', 'large'] as const;
/** A small, medium and large change as a share of a slider's range. */
export const AMOUNT_SHARE: Record<typeof AMOUNTS[number], number> = { small: 0.05, medium: 0.15, large: 0.3 };

type Properties = ToolDeclaration['function']['parameters']['properties'];

/** The function name of a verb on a control: `choose` on `gift-wrap` is `choose_gift_wrap`. */
export const functionName = (verb: string, id: string) => `${verb}_${id.replace(/-/g, '_')}`;

const VERBS: Record<string, string> = { press: 'press', set: 'set_value', change: 'change_value', choose: 'choose', switch: 'switch', open: 'open', close: 'close', fill: 'fill' };
/** The function for a value several choices share, so the person is asked which choice they mean. */
export const SHARED_OPTION = 'choose_option';

/**
 * Turns the call of a per-control function (`set_size{value:70}`) into the generic call the check works on
 * (`set_value{control:size, value:70}`). A call already generic, or to an app action, passes through.
 */
export function expandCall(call: RawCall, hasAction: (name: string) => boolean): RawCall {
  if (BUILT_IN_FUNCTIONS.includes(call.name) || hasAction(call.name)) return call;
  if (call.name === SHARED_OPTION) return { name: 'choose', args: { option: call.args.option } };
  const match = /^([a-z]+)_(.+)$/.exec(call.name);
  if (!match) return call;
  const control = match[2].replace(/_/g, '-');
  if (match[1] === 'increase' || match[1] === 'decrease') return { name: 'change_value', args: { ...call.args, control, direction: match[1] === 'increase' ? 'up' : 'down' } };
  const verb = VERBS[match[1]];
  return verb ? { name: verb, args: { ...call.args, control } } : call;
}

/**
 * The functions the model may call on this screen. Each control on screen has the functions of its kind, named for it and
 * written in its own words (label, options, range), so a 270M model picks a function instead of copying ids out of a list.
 * The control the pointer is on and the one last changed say so in their descriptions, which is what gives "this one" and
 * "it" a meaning. Each app action is a function of its own, and Undo is always there.
 */
export function buildTools(context: VoiceContext, actions: readonly VoiceAction[]): ToolDeclaration[] {
  const tools: ToolDeclaration[] = [];
  const add = (name: string, description: string, properties: Properties = {}, required = Object.keys(properties)) =>
    tools.push({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
  const note = (c: VoiceContext['controls'][number]) => `${context.hover === c.id ? ' The pointer is on it: this one.' : ''}${context.recent === c.id ? ' It was changed last: it.' : ''}`;
  for (const c of context.controls) {
    if (!c.enabled) continue;
    const label = c.label, unit = c.range?.unit ? ` ${c.range.unit}` : '';
    switch (c.kind) {
      case 'button': add(functionName('press', c.id), `Press ${label}.${note(c)}`); break;
      case 'toggle': add(functionName('switch', c.id), `Turn ${label} on or off.${note(c)}`, { state: { type: 'string', description: 'on or off', enum: ['on', 'off'] } }); break;
      case 'choice': add(functionName('choose', c.id), `Choose the ${label}.${note(c)}`, { option: { type: 'string', description: `The ${label}`, enum: c.options ?? [] } }); break;
      case 'slider':
        add(functionName('set', c.id), `Set the ${label} to a number.${note(c)}`, { value: { type: 'number', description: `${c.range?.min} to ${c.range?.max}${unit}` } });
        add(functionName('increase', c.id), `Make the ${label} bigger or more.${note(c)}`);
        add(functionName('decrease', c.id), `Make the ${label} smaller or less.${note(c)}`);
        break;
      case 'dialog': add(functionName('open', c.id), `Open ${label}.${note(c)}`); add(functionName('close', c.id), `Close ${label}.${note(c)}`); break;
      case 'text':
        add(functionName('fill', c.id), `Write words into ${label}.${note(c)}`, { text: { type: 'string', description: 'The words, exactly as said' } });
        add(functionName('open', c.id), `Open ${label} to write in it.${note(c)}`); add(functionName('close', c.id), `Leave ${label}.${note(c)}`);
        break;
    }
  }
  const seen = new Map<string, number>();
  for (const c of context.controls) if (c.kind === 'choice' && c.enabled) for (const option of c.options ?? []) seen.set(option.toLowerCase(), (seen.get(option.toLowerCase()) ?? 0) + 1);
  const shared = [...seen].filter(([, count]) => count > 1).map(([option]) => option);
  if (shared.length) add(SHARED_OPTION, 'Choose a value when only the value is said and it fits more than one setting.', { option: { type: 'string', description: 'The value', enum: shared } });
  for (const action of actions) {
    add(action.id, action.description, Object.fromEntries(Object.entries(action.parameters ?? {}).map(([name, p]) => [name, { type: p.type, description: p.description, ...(p.enum ? { enum: [...p.enum] } : {}) }])));
  }
  add('undo', 'Take back the last thing done.', {}, []);
  return tools;
}
