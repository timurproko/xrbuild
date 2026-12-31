import { VoiceAssistant } from '../assistant.ts';
import { checkCalls } from '../validator.ts';
import type { CheckedAction, CheckResult, CommandsModel } from '../types.ts';
import { COMMAND_KINDS, LANGUAGES, type CommandKind, type Language, type Phrase } from './phrases.ts';
import { SimulatedApp } from './simulation.ts';

export interface PhraseResult {
  phrase: Phrase; ok: boolean; observed: string[]; output: string; ms: number; error?: string;
}

/** What a checked action does, in the notation the phrases expect. A change of a number is scored by its direction when the phrase says up or down. */
function observe(action: CheckedAction, before: (id: string) => unknown, expected: readonly string[]): string {
  if (action.kind === 'undo') return 'undo';
  if (action.kind === 'custom') return `custom:${action.action.id}`;
  const { control, action: what } = action;
  switch (what.type) {
    case 'activate': return `activate:${control.id}`;
    case 'choose': return `choose:${control.id}=${what.option}`;
    case 'toggle': return `toggle:${control.id}=${what.on ? 'on' : 'off'}`;
    case 'open': return `open:${control.id}`;
    case 'close': return `close:${control.id}`;
    case 'fill': return `fill:${control.id}`;
    case 'set': {
      const was = before(control.id);
      const directional = expected.some(item => item === `up:${control.id}` || item === `down:${control.id}`);
      return directional && typeof was === 'number' ? `${what.value > was ? 'up' : what.value < was ? 'down' : 'same'}:${control.id}` : `set:${control.id}=${what.value}`;
    }
  }
}

export function observeChecked(result: CheckResult, before: (id: string) => unknown, expected: readonly string[]): string[] {
  const seen = result.actions.map(action => observe(action, before, expected));
  for (const ambiguity of result.ambiguous) seen.push(`ambiguous:${ambiguity.candidates.map(c => c.id).sort().join('|')}`);
  return seen;
}

/** Says one phrase on its own copy of the test app's screen and compares what the check accepted with what it must do. */
export async function runPhrase(model: CommandsModel, phrase: Phrase): Promise<PhraseResult> {
  const app = new SimulatedApp(phrase.scene, phrase.values, phrase.hover);
  const assistant = new VoiceAssistant({ registry: app.registry, model, settings: { unsure: 'ask', multi: true } });
  if (phrase.setup) assistant.executor.run(checkCalls(phrase.setup, app.registry).actions);
  if (phrase.recent) app.registry.setRecent(phrase.recent);
  const before = new Map(app.values);
  let output = '', ms = 0, checked: CheckResult | null = null, error: string | undefined;
  assistant.subscribe(event => {
    if (event.type === 'model') { output = event.output; ms = event.ms; }
    else if (event.type === 'checked') checked = event.result;
    else if (event.type === 'error') error = event.message;
  });
  await assistant.handle(phrase.text, 'replay');
  const observed = checked ? observeChecked(checked, id => before.get(id), phrase.expect) : [];
  return { phrase, ok: !error && observed.length === phrase.expect.length && observed.every((item, i) => item === phrase.expect[i]), observed, output, ms, error };
}

export async function runReplay(model: CommandsModel, phrases: readonly Phrase[], options: { onResult?(result: PhraseResult, done: number, total: number): void; signal?: AbortSignal } = {}): Promise<PhraseResult[]> {
  const results: PhraseResult[] = [];
  for (const phrase of phrases) {
    if (options.signal?.aborted) break;
    const result = await runPhrase(model, phrase);
    results.push(result);
    options.onResult?.(result, results.length, phrases.length);
  }
  return results;
}

export interface Tally { correct: number; total: number }
export interface Summary {
  byLanguage: Record<Language, Tally>;
  byKind: Record<CommandKind, Tally>;
  byLanguageAndKind: Record<Language, Record<CommandKind, Tally>>;
  latency: { count: number; meanMs: number; p95Ms: number; maxMs: number };
}

const tally = (): Tally => ({ correct: 0, total: 0 });
export const percent = (t: Tally) => t.total ? Math.round((100 * t.correct) / t.total) : 0;

/** Accuracy by language and by kind of command, and the model's time per sentence. */
export function summarize(results: readonly PhraseResult[]): Summary {
  const byLanguage = Object.fromEntries(LANGUAGES.map(l => [l, tally()])) as Record<Language, Tally>;
  const byKind = Object.fromEntries(COMMAND_KINDS.map(k => [k, tally()])) as Record<CommandKind, Tally>;
  const byLanguageAndKind = Object.fromEntries(LANGUAGES.map(l => [l, Object.fromEntries(COMMAND_KINDS.map(k => [k, tally()]))])) as Summary['byLanguageAndKind'];
  for (const { phrase, ok } of results) {
    for (const t of [byLanguage[phrase.language], byKind[phrase.kind], byLanguageAndKind[phrase.language][phrase.kind]]) { t.total++; if (ok) t.correct++; }
  }
  const times = results.filter(r => r.ms > 0).map(r => r.ms).sort((a, b) => a - b);
  const mean = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  return { byLanguage, byKind, byLanguageAndKind, latency: { count: times.length, meanMs: mean, p95Ms: times.length ? times[Math.min(times.length - 1, Math.ceil(0.95 * times.length) - 1)] : 0, maxMs: times.at(-1) ?? 0 } };
}
