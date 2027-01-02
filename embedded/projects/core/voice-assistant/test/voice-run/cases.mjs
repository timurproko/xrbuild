// Cases from what the app declares: every control the live app registers on each of its steps, said in each wording of
// the language's phrasing file, plus the cases written there by hand. A control added to the app is covered by the next
// run without a line here. What a case must do is what the same request does by click (`do`), so the run compares the
// voice result with the click result, not with a value written down twice.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { APP } from './app.mjs';
import { VARIANTS } from './voices.mjs';
import { seedOf } from './audio.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const NUMBER_KINDS = new Set(['slider', 'dial', 'stepper', 'number']);

/** The language's phrasing: `tuning` from <language>.mjs and `held-out` from <language>.held-out.mjs. */
export async function phrasingOf(language, set) {
  const file = path.join(here, 'phrasing', `${language}${set === 'held-out' ? '.held-out' : ''}.mjs`);
  if (!fs.existsSync(file)) throw new Error(`No ${set} phrasing for ${language}: add ${path.relative(process.cwd(), file)}`);
  return (await import(pathToFileURL(file).href)).default;
}

const fill = (template, words) => template.replace(/\{(\w+)\}/g, (_, key) => { if (words[key] === undefined) throw new Error(`"${template}" names {${key}}`); return String(words[key]); });
/** A sentence as written: a control's, option's or step's name in lower case mid-sentence; names said into fields keep theirs. */
const LOWERED = new Set(['label', 'option', 'step']);
const spoken = (template, words) => {
  const text = fill(template, Object.fromEntries(Object.entries(words).map(([k, v]) => [k, LOWERED.has(k) && !template.startsWith(`{${k}}`) ? v.toLowerCase() : v])));
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** What a click does, in the notation the replay scores (replay.ts): `activate:continue`, `choose:color=blue`, `set:size=7`. */
export function notation([control, type, value]) {
  switch (type) {
    case 'activate': case 'open': case 'close': case 'fill': return `${type}:${control}`;
    case 'choose': case 'set': return `${type}:${control}=${value}`;
    case 'toggle': return `toggle:${control}=${value ? 'on' : 'off'}`;
    default: throw new Error(`Unknown action ${type}`);
  }
}

/** Builds every case of one language and set from the catalog the driver read from the live app. */
export function buildCases(catalog, language, set, phrasing) {
  const cases = [], prefix = `${language}.${set === 'held-out' ? 'h.' : ''}`;
  const add = (id, fields) => cases.push({ id: `${prefix}${id}`, language, set, ...fields });
  const sample = label => phrasing.samples[label] ?? phrasing.samples.other;
  const each = (templates, make) => (templates ?? []).forEach((template, i) => make(template, i + 1));

  for (const scene of APP.scenes) {
    const { controls } = catalog[scene];
    const texts = controls.filter(c => c.kind === 'text' && c.enabled);
    const steps = controls.filter(c => APP.stepBar.test(c.id));
    // Buttons that share a label ("Edit" on each card of Review) are said by their own aliases, as a person tells them apart.
    const labels = controls.filter(c => c.enabled).map(c => c.label.toLowerCase());
    const shared = c => labels.filter(l => l === c.label.toLowerCase()).length > 1 && c.aliases?.length;
    const pressed = c => shared(c) ? c.aliases.slice(0, phrasing.button.length).map(a => `${a[0].toUpperCase()}${a.slice(1)}.`) : phrasing.button.map(t => spoken(t, { label: c.label }));
    for (const c of controls) {
      if (!c.enabled || APP.stepBar.test(c.id)) continue;
      const base = { group: 'controls', scene, control: c.id };
      if (c.kind === 'button') each(pressed(c), (text, n) => add(`${scene}.${c.id}.press.${n}`, { ...base, scenario: 'press', say: [text], do: [[c.id, 'activate']] }));
      else if (c.kind === 'choice') {
        // An option name two choices share ("Gold" for color and ribbon) said alone must be asked about, so nothing changes.
        const sharing = option => controls.filter(o => o !== c && o.enabled && o.options?.some(x => x.label.toLowerCase() === option.label.toLowerCase()));
        for (const option of c.options.filter(o => o.value !== c.value)) each(phrasing.choice, (t, n) => {
          const ask = sharing(option).length > 0 && !t.includes('{label}');
          // Said once per scene: by the first sharing choice that does not already hold it.
          if (ask && sharing(option).some(o => controls.indexOf(o) < controls.indexOf(c) && o.options.find(x => x.label.toLowerCase() === option.label.toLowerCase()).value !== o.value)) return;
          add(`${scene}.${c.id}.${option.value}.${n}`, { ...base, scenario: ask ? 'shared option' : 'choose', say: [spoken(t, { label: c.label, option: option.label })], do: ask ? [] : [[c.id, 'choose', option.value]] });
        });
      } else if (NUMBER_KINDS.has(c.kind) && c.range) {
        const { min, max, step = 1 } = c.range, now = c.value;
        const middle = [min + Math.round(0.7 * (max - min) / step) * step, min + Math.round(0.3 * (max - min) / step) * step].find(v => v !== now);
        const targets = [['set', middle, middle], ['max', max, max], ['min', min, min], ['up', now + step, now + step], ['down', now - step, now - step], ['outside', max + 5 * step, null]];
        for (const [scenario, said, value] of targets) {
          if (value !== null && (value === now || value > max || value < min)) continue;
          each(phrasing.number[scenario], (t, n) => add(`${scene}.${c.id}.${scenario}.${n}`, { ...base, scenario, say: [spoken(t, { label: c.label, value: said })], do: value === null ? [] : [[c.id, 'set', value]] }));
        }
      } else if (c.kind === 'toggle') {
        const to = !c.value;
        each(phrasing.toggle[to ? 'on' : 'off'], (t, n) => add(`${scene}.${c.id}.${to ? 'on' : 'off'}.${n}`, { ...base, scenario: 'switch', say: [spoken(t, { label: c.label })], do: [[c.id, 'toggle', to]] }));
      } else if (c.kind === 'text') {
        const value = sample(c.label), next = texts[texts.indexOf(c) + 1];
        const words = { label: c.label, sample: value };
        each(phrasing.text.open, (t, n) => add(`${scene}.${c.id}.open.${n}`, { ...base, scenario: 'open field', say: [spoken(t, words)], do: [[c.id, 'open']] }));
        each(phrasing.text.fillFor?.[c.label] ?? phrasing.text.fill, (t, n) => add(`${scene}.${c.id}.fill.${n}`, { ...base, scenario: 'fill field', say: [spoken(t, words)], do: [[c.id, 'fill', value]] }));
        const focused = { ...base, setup: { focus: c.id } };
        each(phrasing.text.dictate, (t, n) => add(`${scene}.${c.id}.dictate.${n}`, { ...focused, scenario: 'dictate', say: [spoken(t, words)], do: [[c.id, 'fill', value]] }));
        each(phrasing.text.leave, (t, n) => add(`${scene}.${c.id}.leave.${n}`, { ...focused, scenario: 'leave field', say: [spoken(t, words)], do: [[c.id, 'close']] }));
        if (next) each(phrasing.text.next, (t, n) => add(`${scene}.${c.id}.next-field.${n}`, { ...focused, scenario: 'next field', say: [spoken(t, words)], do: [[c.id, 'close'], [next.id, 'open']] }));
        // Into a field, a sentence with command words is written and nothing moves; a sentence that is only a command
        // moves to the field before or after, or from the field at that end presses the step's button, as a click would.
        each(phrasing.text.written, (t, n) => add(`${scene}.${c.id}.command-words.${n}`, { ...focused, scenario: 'command words in field', say: [spoken(t, words)], do: [[c.id, 'fill', spoken(t, words).replace(/[.!?]$/, '')]] }));
        each(phrasing.text.command, (t, n) => {
          const field = texts[texts.indexOf(c) + t.step], press = controls.find(o => o.id === t.press && o.enabled);
          const then = field ? [field.id, 'open'] : press ? [press.id, 'activate'] : null;
          if (then) add(`${scene}.${c.id}.command-in-field.${n}`, { ...focused, scenario: 'command in field', say: [spoken(t.text, words)], do: [[c.id, 'close'], then] });
        });
      }
    }
    steps.forEach((c, index) => {
      const words = { step: c.label, number: index + 1, ordinal: phrasing.ordinals?.[index] ?? index + 1 };
      const base = { group: 'steps', scene, control: c.id };
      if (c.enabled) {
        each(phrasing.step.name, (t, n) => add(`${scene}.${c.id}.by-name.${n}`, { ...base, scenario: 'step by name', say: [spoken(t, words)], do: [[c.id, 'activate']] }));
        each(phrasing.step.number, (t, n) => add(`${scene}.${c.id}.by-number.${n}`, { ...base, scenario: 'step by number', say: [spoken(t, words)], do: [[c.id, 'activate']] }));
      } else {
        // The bar's own step, or one not reached yet (or every one while the order question is open): nothing moves.
        const scenario = index === APP.scenes.indexOf(scene) ? 'current step' : 'step not open';
        each(phrasing.step.closed, (t, n) => add(`${scene}.${c.id}.${scenario === 'current step' ? 'current' : 'not-open'}.${n}`, { ...base, scenario, say: [spoken(t, words)], do: [] }));
      }
    });
    phrasing.ordinary.forEach((text, i) => add(`${scene}.ordinary.${i + 1}`, { group: 'ordinary', scene, control: null, scenario: 'ordinary sentence', say: [text], do: [] }));
  }
  for (const hand of phrasing.cases ?? []) add(hand.id, { group: hand.group, scene: hand.scene, control: hand.control ?? null, scenario: hand.group, setup: hand.setup, say: hand.say, do: hand.do ?? [], expect: hand.expect, form: hand.form });
  return cases.map(c => ({ ...c, turns: c.say.map(turn => typeof turn === 'string' ? { text: turn } : turn), expectedActions: (c.do ?? []).map(notation) }));
}

/** The text of a turn, its pauses dropped: what a person typing it would type. */
export const turnText = turn => (Array.isArray(turn.text) ? turn.text : [turn.text]).filter(part => typeof part === 'string').join(' ');

/** Each case with the way it is said: one variant picked from its id, or (with `all`) each variant in turn. */
export function withVariants(cases, mode = 'one') {
  if (mode === 'all') return cases.flatMap(c => VARIANTS.map(variant => ({ ...c, id: `${c.id}@${variant.id}`, variant })));
  return cases.map(c => ({ ...c, variant: VARIANTS[seedOf(c.id) % VARIANTS.length] }));
}
