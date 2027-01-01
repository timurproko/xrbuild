import type { TestContext } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';

/**
 * A library that uses every kind a library may declare beyond choice and color: toggle, several-of, microphone list, heading and a next-start
 * lock, and that names its own settings tab.
 */
export const kindsLibrary = {
  label: 'Kinds',
  parameters: {
    understanding: { type: 'heading', label: 'Understanding' },
    quiet: { type: 'toggle', label: 'Quiet mode', default: 'on' },
    languages: { type: 'several', label: 'Languages', options: [{ value: 'en', label: 'English' }, { value: 'ru', label: 'Russian' }, { value: 'uk', label: 'Ukrainian' }], default: 'en|ru' },
    microphone: { type: 'device', label: 'Microphone', source: 'audio-input', default: 'default' },
    performance: { type: 'heading', label: 'Performance' },
    device: { type: 'choice', label: 'Runs on', lock: 'next-start', options: [{ value: 'gpu', label: 'Graphics card' }, { value: 'cpu', label: 'Processor' }], default: 'gpu' },
    early: { type: 'toggle', label: 'Load early', lock: 'next-start', default: 'off' },
  },
} as const;

export const KINDS = 'bundled:parameter-kinds';

/** The panel with the library above taken by Launcher, which is the app these tests open. */
export function parameterKindsFixture(t: TestContext) {
  return componentSettingsFixture(t, {
    libraries: { 'parameter-kinds': kindsLibrary },
    launcher: { componentLibraries: {
      'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'accent' } },
      [KINDS]: { props: { quiet: 'quiet', languages: 'languages', device: 'device', early: 'early', microphone: 'microphone' }, defaults: { quiet: 'on', languages: 'en|ru', device: 'gpu', early: 'off', microphone: 'default' } },
    } },
  });
}
