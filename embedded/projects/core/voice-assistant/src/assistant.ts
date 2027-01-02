import type { Ambiguity, CheckedAction, CommandsModel, RawCall, VoiceEvent, VoiceSettings } from './types.ts';
import { DEFAULT_SETTINGS } from './types.ts';
import type { VoiceRegistry } from './registry.ts';
import { buildContext, contextText } from './context.ts';
import { buildTools, expandCall } from './vocabulary.ts';
import { parseCalls } from './parser.ts';
import { checkCalls, describe, normalize } from './validator.ts';
import { Executor } from './executor.ts';
import { matchFixedPhrase } from './fixed-phrases.ts';
import { DONE, matchFieldPhrase } from './field-phrases.ts';

/** The line FunctionGemma was trained to read ahead of the functions; the screen reaches the model as those functions. */
export const SYSTEM_PROMPT = 'You are a model that can do function calling with the following functions';

const YES = new Set(['yes', 'y', 'yep', 'yeah', 'ok', 'okay', 'sure', 'да', 'ага', 'так', 'tak', 'ja', 'jawohl', 'genau']);
const NO = new Set(['no', 'n', 'nope', 'cancel', 'нет', 'не', 'ні', 'nie', 'nein', 'отмена']);

/** How long a changed control stays marked. */
export const HIGHLIGHT_MS = 1500;

export type Outcome =
  | { status: 'ran'; descriptions: string[]; refused: string[] }
  | { status: 'clarify'; question: string; candidates: Array<{ id: string; label: string }> }
  | { status: 'proposal'; descriptions: string[] }
  | { status: 'declined'; reason: string }
  | { status: 'undone'; description: string };

type Pending =
  | { kind: 'clarify'; calls: RawCall[]; ambiguity: Ambiguity }
  | { kind: 'proposal'; actions: CheckedAction[] };

export interface VoiceAssistantOptions {
  registry: VoiceRegistry; model: CommandsModel; settings?: Partial<VoiceSettings>;
  /** Understand common commands by rules before asking the model. On unless the caller measures the model alone. */
  fixedPhrases?: boolean;
}

/**
 * One sentence in, a checked action out: read it by rules when it is a common command, else build the screen's context, ask
 * the commands model and read its calls; check them, run them on the same path as a click, and say what happened. Dictation into a focused text field skips the model.
 */
export class VoiceAssistant {
  readonly registry: VoiceRegistry;
  readonly executor: Executor;
  settings: VoiceSettings;
  private model: CommandsModel;
  private readonly fixed: boolean;
  private pending: Pending | null = null;
  private readonly listeners = new Set<(event: VoiceEvent) => void>();

  constructor(options: VoiceAssistantOptions) {
    this.registry = options.registry;
    this.model = options.model;
    this.fixed = options.fixedPhrases ?? true;
    this.settings = { ...DEFAULT_SETTINGS, ...options.settings };
    this.executor = new Executor(this.registry);
  }

  subscribe(listener: (event: VoiceEvent) => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private emit(event: VoiceEvent) {
    for (const listener of this.listeners) listener(event);
    // A transcript reaches the console only when the person turned on Keep transcripts in logs.
    if (event.type === 'heard' && this.settings.keepText) console.debug('[voice] heard', event.text);
  }

  private highlighted = new Map<string, ReturnType<typeof setTimeout>>();
  /** Marks the controls a command just changed, then takes the mark off again. A control may be changed again meanwhile. */
  private highlight(ids: string[]) {
    for (const id of ids) {
      const control = this.registry.control(id);
      if (!control?.highlight) continue;
      clearTimeout(this.highlighted.get(id));
      control.highlight(true);
      this.highlighted.set(id, setTimeout(() => { this.highlighted.delete(id); this.registry.control(id)?.highlight?.(false); }, HIGHLIGHT_MS));
    }
  }

  get awaiting(): 'clarify' | 'proposal' | null { return this.pending?.kind ?? null; }

  setModel(model: CommandsModel) { this.model = model; }
  get commands(): CommandsModel { return this.model; }

  /** Runs one sentence, typed, replayed or (later) spoken. Never throws: a failure is an `error` event and a declined outcome. */
  async handle(text: string, source: 'typed' | 'replay' | 'speech' = 'typed'): Promise<Outcome> {
    const sentence = text.trim();
    this.emit({ type: 'heard', text: sentence, source });
    try { return await this.understand(sentence); } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.emit({ type: 'error', message });
      return { status: 'declined', reason: message };
    }
  }

  /** Drops the question or proposal that waits for an answer, as the Cancel button of the voice pill does. */
  dismiss(): Outcome | null { if (!this.pending) return null; this.pending = null; return this.decline('Cancelled'); }

  private decline(reason: string): Outcome { this.emit({ type: 'declined', reason }); return { status: 'declined', reason }; }

  private async understand(sentence: string): Promise<Outcome> {
    if (!sentence) return this.decline('Nothing was said');
    const word = normalize(sentence);
    if (this.pending?.kind === 'proposal') {
      const { actions } = this.pending;
      if (YES.has(word)) { this.pending = null; return this.run(actions, []); }
      if (NO.has(word)) { this.pending = null; return this.decline('Cancelled'); }
      this.pending = null;
    } else if (this.pending?.kind === 'clarify') {
      const { calls, ambiguity } = this.pending;
      const chosen = ambiguity.candidates.find((c, i) => [c.id, c.label, String(i + 1)].some(name => normalize(name) === word));
      if (chosen) {
        this.pending = null;
        const answered = calls.map(call => call === ambiguity.call ? { ...call, args: { ...call.args, control: chosen.id } } : call);
        return this.checkAndRun(answered);
      }
      this.pending = null;
    }
    const context = buildContext(this.registry);
    // Words said into a focused text field are the field's text, not a command; "done" gives the voice back to commands.
    if (context.dictation) {
      if (DONE.has(word)) { this.registry.control(context.dictation)?.perform({ type: 'close' }); this.registry.setFocus(undefined); return this.decline('Finished writing'); }
      // Leaving, moving on, emptying or redoing the field are fixed phrases; any other sentence is the field's text.
      const fieldCalls = matchFieldPhrase(sentence, this.registry);
      if (fieldCalls) { this.emit({ type: 'matched', calls: fieldCalls }); return this.checkAndRun(fieldCalls); }
      // Each sentence adds to what the field holds, so a pause in the middle of dictation does not erase the first half.
      const held = this.registry.control(context.dictation)?.read().value;
      return this.checkAndRun([{ name: 'fill', args: { control: context.dictation, text: typeof held === 'string' && held ? `${held} ${sentence}` : sentence } }]);
    }
    const matched = this.fixed ? matchFieldPhrase(sentence, this.registry) ?? matchFixedPhrase(sentence, this.registry) : undefined;
    if (matched) {
      const calls = this.settings.multi ? matched : matched.slice(0, 1);
      this.emit({ type: 'matched', calls });
      return this.checkAndRun(calls);
    }
    const screen = contextText(context);
    this.emit({ type: 'context', context, text: screen });
    const tools = buildTools(context, this.registry.allActions());
    const { output, ms } = await this.model.infer({ text: sentence, context, tools });
    this.emit({ type: 'model', output, ms });
    let calls = parseCalls(output).map(call => expandCall(call, name => Boolean(this.registry.action(name))));
    if (!this.settings.multi) calls = calls.slice(0, 1);
    this.emit({ type: 'calls', calls });
    if (!calls.length) return this.decline('That did not match anything on this screen');
    return this.checkAndRun(calls);
  }

  private checkAndRun(calls: RawCall[]): Outcome {
    const result = checkCalls(calls, this.registry);
    this.emit({ type: 'checked', result });
    for (const refusal of result.refused) for (const id of refusal.missing ?? []) { const field = this.registry.control(id); field?.invalid?.(`${field.label} is needed`); }
    const refused = result.refused.map(r => r.reason);
    const [ambiguity] = result.ambiguous;
    if (ambiguity) {
      if (this.settings.unsure === 'nothing') return this.decline('Not sure which one, so nothing was done');
      if (this.settings.unsure === 'show') {
        const first = ambiguity.candidates[0];
        const guessed = checkCalls(calls.map(call => call === ambiguity.call ? { ...call, args: { ...call.args, control: first.id } } : call), this.registry);
        this.pending = { kind: 'proposal', actions: guessed.actions };
        const descriptions = guessed.actions.map(describe);
        this.emit({ type: 'proposal', descriptions });
        return { status: 'proposal', descriptions };
      }
      this.pending = { kind: 'clarify', calls, ambiguity };
      this.emit({ type: 'clarify', question: ambiguity.question, candidates: ambiguity.candidates });
      return { status: 'clarify', question: ambiguity.question, candidates: ambiguity.candidates };
    }
    if (!result.actions.length) return this.decline(refused[0] ?? 'Nothing could be done');
    return this.run(result.actions, refused);
  }

  private run(actions: CheckedAction[], refused: string[]): Outcome {
    if (actions.length === 1 && actions[0].kind === 'undo') {
      const undone = this.executor.undo();
      if ('refusal' in undone) return this.decline(undone.refusal);
      this.emit({ type: 'undone', description: undone.description });
      return { status: 'undone', description: undone.description };
    }
    const descriptions = this.executor.run(actions);
    const controls = [...new Set(actions.flatMap(action => action.kind === 'control' ? [action.control.id] : []))];
    this.emit({ type: 'ran', descriptions, controls });
    if (this.settings.feedback) this.highlight(controls);
    for (const reason of refused) this.emit({ type: 'declined', reason });
    return { status: 'ran', descriptions, refused };
  }
}
