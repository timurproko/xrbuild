import { componentToggleOn, type ComponentLibrary } from '@app/runtime';
import { DEFAULT_SETTINGS, SPEECH_LANGUAGES, SPEECH_LANGUAGE_NAMES, type SpeechLanguage, type VoiceSettings } from './types.ts';

/**
 * The library's parameters as the App card shows them, in the order the plan gives: the everyday ones first, then
 * languages, understanding, performance and diagnostics. Only settings the code honours are declared.
 */
export const componentLibrary = {
  label: 'Voice',
  parameters: {
    voice: { type: 'toggle', label: 'Voice', default: 'on' },
    microphone: { type: 'device', label: 'Microphone', source: 'audio-input', default: 'default' },
    listening: { type: 'choice', label: 'Listening', default: 'continuous',
      options: [{ value: 'continuous', label: 'Continuous' }, { value: 'push', label: 'Push to talk' }] },
    feedback: { type: 'toggle', label: 'Action feedback', default: 'on' },
    captions: { type: 'choice', label: 'Captions', default: 'live',
      options: [{ value: 'live', label: 'Live words' }, { value: 'final', label: 'Final sentence' }, { value: 'off', label: 'Off' }] },
    languagesHeading: { type: 'heading', label: 'Languages' },
    languages: { type: 'several', label: 'Languages', default: SPEECH_LANGUAGES.join('|'), lock: 'next-start',
      options: SPEECH_LANGUAGES.map(value => ({ value, label: SPEECH_LANGUAGE_NAMES[value] })) },
    spoken: { type: 'choice', label: 'Spoken language', default: 'auto',
      options: [{ value: 'auto', label: 'Detect automatically' }, ...SPEECH_LANGUAGES.map(value => ({ value, label: SPEECH_LANGUAGE_NAMES[value] }))] },
    understandingHeading: { type: 'heading', label: 'Understanding' },
    unsure: { type: 'choice', label: 'When unsure', default: 'ask',
      options: [{ value: 'ask', label: 'Ask which one' }, { value: 'show', label: 'Show what it would do' }, { value: 'nothing', label: 'Do nothing' }] },
    multi: { type: 'toggle', label: 'Several actions', default: 'on' },
    performanceHeading: { type: 'heading', label: 'Performance' },
    accuracy: { type: 'choice', label: 'Speech accuracy', default: 'standard',
      options: [{ value: 'light', label: 'Light' }, { value: 'standard', label: 'Standard' }, { value: 'best', label: 'Best' }] },
    device: { type: 'choice', label: 'Commands model on', default: 'gpu', lock: 'next-start',
      options: [{ value: 'gpu', label: 'Graphics card · 570 MB' }, { value: 'cpu', label: 'Processor · 570 MB' }, { value: 'either', label: 'Either · 570 MB' }] },
    load: { type: 'choice', label: 'Load models', default: 'start', lock: 'next-start',
      options: [{ value: 'start', label: 'When the app starts' }, { value: 'first-use', label: 'On first use' }] },
    diagnosticsHeading: { type: 'heading', label: 'Diagnostics' },
    developer: { type: 'toggle', label: 'Developer view', default: 'off' },
    keepText: { type: 'toggle', label: 'Keep transcripts in logs', default: 'off' },
  },
} as const satisfies ComponentLibrary;

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T => allowed.includes(value as T) ? value as T : fallback;
const toggle = (value: string | undefined, fallback: boolean) => value === undefined ? fallback : componentToggleOn(value);

/** The settings from the scene props the panel's library values arrive as (every value a string). */
export function readVoiceSettings(props: Record<string, string | undefined>): VoiceSettings {
  const chosen = (props.languages ?? '').split('|').filter((code): code is SpeechLanguage => SPEECH_LANGUAGES.includes(code as SpeechLanguage));
  return {
    voice: toggle(props.voice, DEFAULT_SETTINGS.voice),
    microphone: props.microphone && /^(default|device:.{1,160})$/.test(props.microphone) ? props.microphone : DEFAULT_SETTINGS.microphone,
    listening: pick(props.listening, ['continuous', 'push'], DEFAULT_SETTINGS.listening),
    feedback: toggle(props.feedback, DEFAULT_SETTINGS.feedback),
    captions: pick(props.captions, ['live', 'final', 'off'], DEFAULT_SETTINGS.captions),
    languages: chosen.length ? chosen : [...DEFAULT_SETTINGS.languages],
    spoken: pick(props.spoken, ['auto', ...SPEECH_LANGUAGES], DEFAULT_SETTINGS.spoken),
    accuracy: pick(props.accuracy, ['light', 'standard', 'best'], DEFAULT_SETTINGS.accuracy),
    unsure: pick(props.unsure, ['ask', 'show', 'nothing'], DEFAULT_SETTINGS.unsure),
    multi: toggle(props.multi, DEFAULT_SETTINGS.multi),
    device: pick(props.device, ['gpu', 'cpu', 'either'], DEFAULT_SETTINGS.device),
    load: pick(props.load, ['start', 'first-use'], DEFAULT_SETTINGS.load),
    developer: toggle(props.developer, DEFAULT_SETTINGS.developer),
    keepText: toggle(props.keepText, DEFAULT_SETTINGS.keepText),
  };
}
