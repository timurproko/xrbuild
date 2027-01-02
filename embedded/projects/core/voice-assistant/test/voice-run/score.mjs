// Scoring: whether the screen ended as the click left it, at which stage a failed case went wrong, a summary per control,
// stage and group, and the comparison with the run before.

const NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };

/** Text as compared: lower case, no punctuation, digits run together ("81-300" and "81 300" are one number). */
export const normalText = text => String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/(\d)\s+(?=\d)/g, '$1').replace(/\s+/g, ' ').trim();
const words = text => normalText(text).split(' ').filter(Boolean).map(word => NUMBERS[word] !== undefined ? String(NUMBERS[word]) : word);

/** Word edits between what was said and what was heard, over the words said. */
export function transcriptErrors(said, heard) {
  const a = words(said), b = words(heard);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return { edits: d[a.length][b.length], words: a.length };
}

const same = (a, b) => typeof a === 'string' || typeof b === 'string' ? normalText(a ?? '') === normalText(b ?? '') : a === b;

/** The parts of `actual` that differ from `expected`: the step, the focus and each value either names. */
export function differences(expected, actual, { only = false } = {}) {
  const out = [];
  if (expected.scene !== undefined && expected.scene !== actual.scene) out.push({ key: 'scene', expected: expected.scene, actual: actual.scene });
  if (expected.focus !== undefined && expected.focus !== actual.focus) out.push({ key: 'focus', expected: expected.focus, actual: actual.focus });
  const keys = only ? Object.keys(expected.values ?? {}) : [...new Set([...Object.keys(expected.values ?? {}), ...Object.keys(actual.values ?? {})])];
  for (const key of keys) if (!same(expected.values?.[key], actual.values?.[key])) out.push({ key, expected: expected.values?.[key], actual: actual.values?.[key] });
  return out;
}

/** The click result with the case's own expectations laid over it. */
export const expectedOf = (reference, expect = {}) => ({ scene: expect.scene ?? reference.scene, focus: expect.focus !== undefined ? expect.focus : reference.focus, values: { ...reference.values, ...expect.values } });

/** How many of the values a form case asked for ended up on the screen, turn by turn for a case with several. */
export function filled(c, turnSnapshots, actual) {
  let met = 0, total = 0;
  const count = (expect, snap) => {
    for (const [key, value] of Object.entries(expect?.values ?? {})) { total++; if (same(value, snap.values[key])) met++; }
    if (expect?.scene !== undefined) { total++; if (expect.scene === snap.scene) met++; }
  };
  if (c.turns.some(t => t.expect)) c.turns.forEach((turn, i) => count(turn.expect, turnSnapshots[i]));
  else count(c.expect, actual);
  return { met, total };
}

export const STAGES = ['nothing heard', 'sentence end', 'language', 'transcript', 'command', 'screen'];

/** The first stage of a failed case that did not do its part. `typedPassed` is the same case typed, when it ran. */
export function failedStage({ mode, c, heard, partial, chosen, transcript, typedPassed }) {
  if (mode === 'speech') {
    const spoken = heard.filter(t => !t.refused);
    if (!spoken.length && !partial && !heard.some(t => t.refused)) return 'nothing heard';
    if (heard.some(t => t.refused) || spoken.some(t => t.language !== c.language)) return 'language';
    if (spoken.length !== c.turns.length) return 'sentence end';
    if (transcript.edits && typedPassed !== false) return 'transcript';
  }
  const known = c.expectedActions.length || !c.expect;
  if (known && JSON.stringify(chosen) === JSON.stringify(c.expectedActions)) return 'screen';
  return 'command';
}

const rate = t => t.total ? Math.round((100 * t.passed) / t.total) : 0;
const tally = (map, key, pass) => { const t = map[key] ??= { passed: 0, total: 0 }; t.total++; if (pass) t.passed++; };

export function summarize(results, previous) {
  const modes = [...new Set(results.map(r => r.mode))];
  const out = { modes: {}, comparison: {} };
  for (const mode of modes) {
    const own = results.filter(r => r.mode === mode);
    const m = { bySet: {}, byControl: {}, byGroup: {}, byScenario: {}, byScene: {}, stages: {}, form: { met: 0, total: 0 }, timing: null };
    for (const r of own) {
      tally(m.bySet, r.set, r.pass);
      tally(m.byGroup, r.group, r.pass);
      tally(m.byScenario, r.scenario, r.pass);
      tally(m.byScene, r.scene, r.pass);
      if (r.control) tally(m.byControl, r.control, r.pass);
      if (!r.pass) m.stages[r.stage] = (m.stages[r.stage] ?? 0) + 1;
      if (r.filled) { m.form.met += r.filled.met; m.form.total += r.filled.total; }
    }
    const timed = own.flatMap(r => (r.heard ?? []).filter(t => t.timing));
    const mean = pick => timed.length ? Math.round(timed.reduce((a, t) => a + pick(t.timing), 0) / timed.length) : null;
    if (timed.length) m.timing = { turns: timed.length, afterEndMs: mean(t => t.afterEndMs), asrMs: mean(t => t.asrMs), lidMs: mean(t => t.lidMs), commandMs: mean(t => t.commandMs) };
    const words = own.reduce((a, r) => ({ edits: a.edits + (r.transcript?.edits ?? 0), words: a.words + (r.transcript?.words ?? 0) }), { edits: 0, words: 0 });
    if (words.words) m.wordError = words.edits / words.words;
    out.modes[mode] = m;
    if (previous) {
      const before = new Map(previous.filter(r => r.mode === mode).map(r => [r.id, r.pass]));
      const cmp = { better: [], worse: [], unchanged: 0, new: 0 };
      for (const r of own) {
        if (!before.has(r.id)) cmp.new++;
        else if (!before.get(r.id) && r.pass) cmp.better.push(r.id);
        else if (before.get(r.id) && !r.pass) cmp.worse.push(r.id);
        else cmp.unchanged++;
      }
      out.comparison[mode] = cmp;
    }
  }
  return out;
}

const pct = (passed, total) => `${rate({ passed, total })}% (${passed}/${total})`;
const table = (title, map, heldOut) => {
  const rows = Object.entries(map).sort((a, b) => rate(a[1]) - rate(b[1]) || a[0].localeCompare(b[0]));
  return [`| ${title} | First try |`, '|---|---|', ...rows.map(([key, t]) => `| ${key}${heldOut?.has(key) ? ' (held out)' : ''} | ${pct(t.passed, t.total)} |`)].join('\n');
};

/** The summary as Markdown, held-out results on their own line and no per-case line of them. */
export function markdown(run, summary, results) {
  const lines = [`# Voice run ${run.name}`, '', `${run.when} on ${run.machine.cpu}; graphics ${run.machine.gpu}; Node ${run.machine.node}.`,
    `Driver: ${run.driver}. Commands model: ${run.model}. Fixed phrases: ${run.rules ? 'on' : 'off'}. Settings: \`${JSON.stringify(run.settings)}\`.`,
    `Voices: ${run.voices}. Variants: ${run.variants}. Took ${Math.round(run.seconds)} s.`, '',
    'Synthesized voices are clearer than people: a good score here does not prove the app hears a real voice as well.', ''];
  for (const [mode, m] of Object.entries(summary.modes)) {
    lines.push(`## ${mode === 'speech' ? 'Spoken' : 'Typed'}`, '');
    for (const [set, t] of Object.entries(m.bySet)) lines.push(`- ${set}: ${pct(t.passed, t.total)} first try`);
    if (m.form.total) lines.push(`- Filled by voice in form cases: ${pct(m.form.met, m.form.total)}`);
    if (m.wordError !== undefined) lines.push(`- Word error: ${(m.wordError * 100).toFixed(1)}%`);
    if (m.timing) lines.push(`- Per turn: ${m.timing.afterEndMs} ms from the end of speech to the action, recognition ${m.timing.asrMs} ms, language ${m.timing.lidMs} ms, command ${m.timing.commandMs} ms`);
    const cmp = summary.comparison[mode];
    if (cmp) lines.push(`- Against ${run.against}: ${cmp.better.length} better, ${cmp.worse.length} worse, ${cmp.unchanged} unchanged, ${cmp.new} new`);
    lines.push('', '| Failed stage | Cases |', '|---|---|', ...STAGES.filter(s => m.stages[s]).map(s => `| ${s} | ${m.stages[s]} |`), '');
    lines.push(table('Group', m.byGroup), '', table('Scenario', m.byScenario), '', table('Control', m.byControl), '');
    if (cmp?.worse.length) lines.push('Worse than before:', ...cmp.worse.filter(id => !id.includes('.h.')).map(id => `- ${id}`), '');
    if (cmp?.better.length) lines.push('Better than before:', ...cmp.better.filter(id => !id.includes('.h.')).map(id => `- ${id}`), '');
    const failed = results.filter(r => r.mode === mode && !r.pass && r.set !== 'held-out');
    if (failed.length) {
      lines.push('| Failed case (tuning set) | Stage | Said | Heard | Chosen | Expected |', '|---|---|---|---|---|---|');
      for (const r of failed) lines.push(`| ${r.id} | ${r.stage} | ${r.said.join(' / ')} | ${(r.heard ?? []).map(t => `${t.text} (${t.language})`).join(' / ')} | ${r.chosen.join(', ') || r.outcome || '-'} | ${r.expectedActions.join(', ') || r.diff.map(d => `${d.key}=${d.expected}`).join(', ') || 'no change'} |`);
      lines.push('');
    }
  }
  return lines.join('\n');
}
