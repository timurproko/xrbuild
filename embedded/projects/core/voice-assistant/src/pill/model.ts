import type { VoiceAssistant } from '../assistant.ts';
import type { SpeechSnapshot } from '../speech/controller.ts';
import type { VoiceSettings } from '../types.ts';

export type PillMode =
  | 'listening' | 'paused' | 'push-idle' | 'hearing' | 'working' | 'result' | 'declined' | 'undone'
  | 'clarify' | 'proposal' | 'dictating' | 'loading' | 'blocked';

export interface PillChoice { label: string; primary?: boolean; run(): void }

/** What the pill shows: a mode, its words and, for a question, what was said and the answers. */
export interface PillView { mode: PillMode; text: string; progress?: number; field?: string; heard?: string; choices?: PillChoice[]; language: string | null }

/** How long a result stays on the pill, in seconds; a question stays until it is answered. */
export const RESULT_SECONDS = 2.6, DECLINED_SECONDS = 3.2;
export const BLOCKED_TEXT = 'Microphone blocked · choose one in App > Audio';

export interface PillInput {
  speech: SpeechSnapshot;
  settings: Pick<VoiceSettings, 'voice' | 'captions' | 'feedback' | 'listening' | 'unsure'>;
  /** The question or proposal the assistant waits an answer to. */
  awaiting: 'clarify' | 'proposal' | null;
  /** The label of the text field that takes dictation, when one does. */
  field?: string;
  /** Seconds since `speech.result` was set. */
  resultAge: number;
  choices?: () => PillChoice[];
}

/** The answers a question shows, each running what saying it would: a choice by its name, Yes and No by their words, Cancel by dropping the question. */
export function answersFor(assistant: VoiceAssistant, result: SpeechSnapshot['result']): PillChoice[] {
  const say = (words: string) => () => { void assistant.handle(words, 'typed'); };
  if (result?.kind === 'proposal') return [{ label: 'Yes', primary: true, run: say('yes') }, { label: 'No', run: say('no') }];
  if (result?.kind === 'clarify') return [
    ...(result.candidates ?? []).slice(0, 3).map(candidate => ({ label: candidate.label, run: say(candidate.label) })),
    { label: 'Cancel', run: () => { assistant.dismiss(); } },
  ];
  return [];
}

/** The pill's mode and words for the speech now: pure, so each state is a value a test reads. */
export function pillView({ speech, settings, awaiting, field, resultAge, choices }: PillInput): PillView {
  const language = speech.language;
  const view = (mode: PillMode, text = '', more: Partial<PillView> = {}): PillView => ({ mode, text, language, ...more });
  if (!settings.voice) return view('paused', 'Voice is off in the settings');
  if (speech.models.state === 'failed') return view('blocked', speech.models.message ?? 'The speech models could not load');
  if (speech.state === 'blocked' || (speech.mic !== 'closed' && speech.mic !== 'open')) return view('blocked', BLOCKED_TEXT);
  if (speech.state === 'loading') return view('loading', '', { progress: speech.models.total ? Math.min(1, (speech.models.loaded ?? 0) / speech.models.total) : 0 });
  const result = speech.result;
  if (awaiting && result && result.kind === awaiting && settings.unsure !== 'nothing') {
    const heard = speech.final ? `You said “${speech.final}”` : '';
    if (awaiting === 'proposal') return view('proposal', `Do this? ${(result.descriptions ?? [result.text]).join(' · ')}`, { heard, choices: choices?.() });
    return view('clarify', result.text, { heard, choices: choices?.() });
  }
  if (speech.state === 'hearing') {
    if (field) return view('dictating', '', { field });
    return view('hearing', settings.captions === 'live' ? speech.partial : settings.captions === 'final' ? '…' : '');
  }
  if (speech.state === 'working') return view('working', settings.captions !== 'off' && speech.final ? speech.final : '');
  if (result && settings.feedback && result.kind !== 'clarify' && result.kind !== 'proposal') {
    const seconds = result.kind === 'ran' || result.kind === 'undone' ? RESULT_SECONDS : DECLINED_SECONDS;
    if (resultAge < seconds) {
      if (result.kind === 'ran') return view('result', result.text);
      if (result.kind === 'undone') return view('undone', result.text.replace(/^Undid /, ''));
      if (result.text === 'Finished writing') return view('result', result.text);
      if (result.text === 'Cancelled') return view('undone', result.text);
      return view('declined', result.text);
    }
  }
  if (field) return view('dictating', '', { field });
  if (speech.state === 'off') return view('paused');
  return view(speech.state === 'waiting' && settings.listening === 'push' ? 'push-idle' : 'listening');
}
