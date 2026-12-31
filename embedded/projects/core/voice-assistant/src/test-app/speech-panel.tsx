import { Mic } from 'lucide';
import { Button, Label } from '@app/ui-components';
import { useVoiceAssistant, useVoiceSpeech, useVoiceSpeechController } from '../react.tsx';
import { MICROPHONE_MESSAGES } from '../speech/capture.ts';
import { languageName } from '../speech/language.ts';
import type { SpeechSnapshot } from '../speech/controller.ts';

const Y = { status: -0.145, heard: -0.162, result: -0.179, choices: -0.205 };

/** Long captions keep the width of the grid: the heard words keep their end, the rest their start. */
const clip = (text: string, most: number, end = false) => text.length <= most ? text : end ? `…${text.slice(-(most - 1))}` : `${text.slice(0, most - 1)}…`;

/** What the voice is doing, in one plain line. */
export function statusLine(speech: SpeechSnapshot, listening: 'continuous' | 'push'): string {
  if (speech.models.state === 'failed') return speech.models.message ?? 'The speech models could not load';
  if (speech.mic !== 'closed' && speech.mic !== 'open') return MICROPHONE_MESSAGES[speech.mic];
  switch (speech.state) {
    case 'off': return 'Voice is off. Press the microphone to start.';
    case 'loading': return speech.models.total ? `Loading speech models, ${Math.round(100 * (speech.models.loaded ?? 0) / speech.models.total)}%` : 'Loading speech models';
    case 'listening': return speech.micFallback ? 'Listening · chosen microphone not connected, using the system default' : 'Listening';
    case 'hearing': return 'Hearing you';
    case 'working': return 'Working on it';
    case 'waiting': return listening === 'push' ? 'Hold the microphone, or the V key, and speak' : 'Listening';
    default: return 'The microphone is not available';
  }
}

/**
 * The first release's captions and feedback, drawn with UI Kit's own parts: a round microphone button, a status line with the
 * language heard, the words heard, what the assistant did and, when it asked, a button for each choice.
 */
export function SpeechPanel() {
  const speech = useVoiceSpeech();
  const controller = useVoiceSpeechController();
  const assistant = useVoiceAssistant();
  if (!speech || !controller || !assistant) return null;
  const { captions, feedback, listening, voice } = assistant.settings;
  const how = speech.languageSource === 'detected' ? ', detected' : speech.languageSource === 'fixed' ? ', fixed' : '';
  const language = speech.language && speech.state !== 'off' ? `${languageName(speech.language)}${how}` : '';
  const status = voice ? `${statusLine(speech, listening)}${language ? ` · ${language}` : ''}` : 'Voice is off in the settings';
  const heard = captions === 'live' ? speech.partial || speech.final : captions === 'final' ? speech.final : '';
  const result = feedback && speech.result ? speech.result : null;
  const on = speech.state !== 'off' && speech.state !== 'blocked';
  return <>
    <Button title={on ? 'Microphone on' : 'Microphone off'} shape="round" text="" icon={Mic} enabled={voice} configure={control => { control.status.visible = false; }} position={[-0.19, -0.168, 0]}
      onClick={() => { void controller.press(); }} onRelease={() => { void controller.release(); }} />
    <Label text={clip(status, 92)} align="left" tone="muted" size={0.008} position={[-0.155, Y.status, 0]} />
    {heard ? <Label text={`Heard: ${clip(heard, 56, true)}`} align="left" size={0.0095} position={[-0.155, Y.heard, 0]} /> : null}
    {result ? <Label text={clip(result.text, 72)} align="left" tone={result.kind === 'ran' || result.kind === 'undone' ? undefined : 'muted'} size={0.0095} position={[-0.155, Y.result, 0]} /> : null}
    {result?.kind === 'clarify' && result.candidates ? result.candidates.slice(0, 3).map((candidate, index) =>
      <Button key={candidate.id} title={candidate.label} shape="pill" compact text={clip(candidate.label, 16)} position={[-0.1 + index * 0.1, Y.choices, 0]} onClick={() => { void assistant.handle(candidate.label, 'typed'); }} />) : null}
  </>;
}
