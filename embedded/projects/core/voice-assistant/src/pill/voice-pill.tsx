import { useLayoutEffect, useRef } from 'react';
import type { Group } from 'three';
import { useFrame, useRuntime } from '@app/runtime/react';
import { useUiKitTheme } from '@app/runtime/ui/react';
import { useVoiceAssistant, useVoiceSpeechController } from '../react.tsx';
import { answersFor, pillView, type PillView } from './model.ts';
import { VoicePill as Pill } from './voice-pill.ts';

export { PILL_W } from './voice-pill.ts';
export { pillView, answersFor, type PillView, type PillInput, type PillMode, type PillChoice } from './model.ts';

export interface VoicePillProps { position?: [number, number, number] }

/**
 * The voice pill an app places under its panel: the microphone with its state ring, the waveform of the live input level, one caption
 * line, the result, the language heard, and, when the assistant is unsure, the question with a button for each answer. It reads the
 * speech controller and the assistant of the nearest providers and draws nothing where there is no speech.
 */
export function VoicePill({ position }: VoicePillProps) {
  const app = useRuntime();
  const theme = useUiKitTheme();
  const controller = useVoiceSpeechController();
  const assistant = useVoiceAssistant();
  const host = useRef<Group>(null);
  const pill = useRef<Pill | null>(null);
  const latest = useRef({ controller, assistant });
  latest.current = { controller, assistant };
  const shown = useRef({ key: '', result: null as unknown, at: 0, clock: 0 });
  useLayoutEffect(() => {
    const made = new Pill(theme, app.runtime.interaction);
    made.onMicDown = () => { void latest.current.controller?.press(); };
    made.onMicUp = () => { void latest.current.controller?.release(); };
    host.current!.add(made);
    pill.current = made;
    shown.current.key = '';
    return () => { host.current?.remove(made); made.dispose(); pill.current = null; };
  }, [app, theme]);
  useFrame(({ deltaSeconds }) => {
    const made = pill.current, { controller: speech, assistant: voice } = latest.current;
    if (!made || !speech || !voice) return;
    const state = shown.current;
    state.clock += deltaSeconds;
    const snapshot = speech.snapshot;
    if (snapshot.result !== state.result) { state.result = snapshot.result; state.at = state.clock; }
    const focus = voice.registry.focus;
    const view = pillView({
      speech: snapshot, settings: voice.settings, awaiting: voice.awaiting, resultAge: state.clock - state.at,
      field: focus ? voice.registry.control(focus)?.label : undefined, choices: () => answersFor(voice, snapshot.result),
    });
    const key = JSON.stringify([view.mode, view.text, view.progress, view.field, view.heard, view.choices?.map(choice => choice.label), voice.settings.captions]);
    if (key !== state.key) { state.key = key; apply(made, view, voice.settings.captions); }
    if (view.language) made.setLanguage(view.language);
    made.level = speech.level;
    made.update(Math.min(0.1, deltaSeconds));
  });
  return <group ref={host} position={position} />;
}

function apply(pill: Pill, view: PillView, captions: 'live' | 'final' | 'off') {
  pill.captions = captions;
  if (view.mode === 'clarify' || view.mode === 'proposal') pill.ask(view.mode, view.text, view.heard ?? '', view.choices ?? []);
  else pill.set(view.mode, view.text, { progress: view.progress, field: view.field });
}
