import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { VoiceAssistant } from './assistant.ts';
import type { SpeechController, SpeechSnapshot } from './speech/controller.ts';
import type { ControlAction, ControlKind, ControlOption, ControlRange, ControlState, VoiceAction, VoiceControl } from './types.ts';

const AssistantContext = createContext<VoiceAssistant | null>(null);

/** Makes one assistant the one the hooks below register with. An app that does not declare Voice Assistant never renders it. */
export function VoiceAssistantProvider({ assistant, children }: { assistant: VoiceAssistant; children?: ReactNode }) {
  return <AssistantContext.Provider value={assistant}>{children}</AssistantContext.Provider>;
}

/** The assistant of the nearest provider, or null outside one (a control then simply is not declared). */
export const useVoiceAssistant = () => useContext(AssistantContext);

export interface VoiceControlDeclaration {
  id: string; kind: ControlKind; label: string;
  aliases?: readonly string[]; options?: readonly ControlOption[]; range?: ControlRange; required?: boolean; submit?: boolean;
  window?: string; dismiss?: boolean; guarded?: boolean; step?: number;
  read(): ControlState;
  perform(action: ControlAction): void;
  highlight?(on: boolean): void;
  invalid?(message: string | null): void;
}

/**
 * Declares a control while the component is mounted. `read` and `perform` are read fresh each time, so they may close over
 * the component's current props and state; the declaration itself is made again only when what the model reads changes.
 */
export function useVoiceControl(declaration: VoiceControlDeclaration): void {
  const assistant = useVoiceAssistant();
  const latest = useRef(declaration);
  latest.current = declaration;
  const key = JSON.stringify([declaration.id, declaration.kind, declaration.label, declaration.aliases, declaration.options, declaration.range, declaration.required, declaration.submit,
    declaration.window, declaration.dismiss, declaration.guarded, declaration.step]);
  useLayoutEffect(() => {
    if (!assistant) return;
    const control: VoiceControl = {
      id: latest.current.id, kind: latest.current.kind, label: latest.current.label, aliases: latest.current.aliases,
      options: latest.current.options, range: latest.current.range, required: latest.current.required, submit: latest.current.submit,
      window: latest.current.window, dismiss: latest.current.dismiss, guarded: latest.current.guarded, step: latest.current.step,
      read: () => latest.current.read(), perform: action => latest.current.perform(action),
      highlight: on => latest.current.highlight?.(on), invalid: message => latest.current.invalid?.(message),
    };
    return assistant.registry.registerControl(control);
  }, [assistant, key]);
}

/** The id of the control that has the keyboard and takes spoken words as text (the one in `registry.focus`), or undefined. */
export function useVoiceFocus(): string | undefined {
  const assistant = useVoiceAssistant();
  return useSyncExternalStore(assistant ? assistant.registry.subscribe.bind(assistant.registry) : NOTHING, () => assistant?.registry.focus);
}

/** Declares an app action (one no single control owns) while the component is mounted. */
export function useVoiceAction(action: VoiceAction): void {
  const assistant = useVoiceAssistant();
  const latest = useRef(action);
  latest.current = action;
  const key = JSON.stringify([action.id, action.description, action.parameters, action.aliases, action.guarded]);
  useLayoutEffect(() => {
    if (!assistant) return;
    return assistant.registry.registerAction({ id: latest.current.id, description: latest.current.description, parameters: latest.current.parameters, aliases: latest.current.aliases,
      guarded: latest.current.guarded, perform: args => latest.current.perform(args), undo: latest.current.undo ? args => latest.current.undo!(args) : undefined });
  }, [assistant, key]);
}

/** Names the scene the app shows, so a sentence is read against this screen's controls. */
export function useVoiceScene(scene: string): void {
  const assistant = useVoiceAssistant();
  useLayoutEffect(() => { assistant?.registry.setScene(scene); }, [assistant, scene]);
}


const NOTHING = () => () => {};
const SpeechContext = createContext<SpeechController | null>(null);

/** Makes one speech controller the one `useVoiceSpeech` and `useVoiceSpeechController` read. */
export function VoiceSpeechProvider({ controller, children }: { controller: SpeechController | null; children?: ReactNode }) {
  return <SpeechContext.Provider value={controller}>{children}</SpeechContext.Provider>;
}
export const useVoiceSpeechController = () => useContext(SpeechContext);

/** What the speech pipeline is doing now (listening, words heard, language, result), or null where there is no speech. */
export function useVoiceSpeech(): SpeechSnapshot | null {
  const controller = useContext(SpeechContext);
  return useSyncExternalStore(controller ? listener => controller.subscribe(event => { if (event.type === 'state') listener(); }) : NOTHING, () => controller?.snapshot ?? null);
}
