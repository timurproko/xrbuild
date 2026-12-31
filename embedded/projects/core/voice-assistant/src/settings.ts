import { componentToggleOn, type ComponentLibrary } from '@app/runtime';
import { DEFAULT_SETTINGS, type VoiceSettings } from './types.ts';

/**
 * The library's parameters as the App card shows them. Only settings the code honours are declared: Voice, Listening,
 * Languages, Spoken language, Speech accuracy, Captions and Action feedback arrive with the builds that read them.
 */
export const componentLibrary = {
  label: 'Voice',
  parameters: {
    understandingHeading: { type: 'heading', label: 'Understanding' },
    unsure: { type: 'choice', label: 'When unsure', default: 'ask',
      options: [{ value: 'ask', label: 'Ask which one' }, { value: 'show', label: 'Show what it would do' }, { value: 'nothing', label: 'Do nothing' }] },
    multi: { type: 'toggle', label: 'Several actions', default: 'on' },
    performanceHeading: { type: 'heading', label: 'Performance' },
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

/** The settings from the scene props the panel's library values arrive as (every value a string). */
export function readVoiceSettings(props: Record<string, string | undefined>): VoiceSettings {
  return {
    unsure: pick(props.unsure, ['ask', 'show', 'nothing'], DEFAULT_SETTINGS.unsure),
    multi: props.multi === undefined ? DEFAULT_SETTINGS.multi : componentToggleOn(props.multi),
    device: pick(props.device, ['gpu', 'cpu', 'either'], DEFAULT_SETTINGS.device),
    load: pick(props.load, ['start', 'first-use'], DEFAULT_SETTINGS.load),
    developer: props.developer === undefined ? DEFAULT_SETTINGS.developer : componentToggleOn(props.developer),
    keepText: props.keepText === undefined ? DEFAULT_SETTINGS.keepText : componentToggleOn(props.keepText),
  };
}
