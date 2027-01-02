import type { CheckItem, TestState } from '../../shared/models/debug-tests.ts';

/**
 * A Prerequisites row the page reads itself, beside the rows the panel lists: the Quest's connection, or whether the panel
 * is free. Prerequisites lists only what must be done or true before Play, each row with a state the app reads; what a
 * person does during the test is asked by the test when it is time, so no row is a note.
 */
export type Need = { text: string; live: 'headset' | 'free' };
type App = { id: string; manifest?: { scripts?: { dev?: string }; appSettings?: { id: string; type: string }[] } };

/** The tests that record or replay the hand-tracking cameras with no app, by family (tools/pc-checks/splits.mjs). */
const camera = ['turn', 'tune', 'record'];
/** Whether a test records or replays the hand-tracking cameras, so it runs no app. */
export const usesCameras = (spec: Pick<CheckItem, 'id' | 'family'>) => camera.includes(spec.family ?? spec.id);
/** A step over Wi-Fi alone (tools/pc-checks/parts.mjs wifiOnly): its last row is the panel's Quest connected over Wi-Fi. */
export const wifiOnly = (check: string, part: string) => part === 'wifi' && ['eyes', 'webxr-hands'].includes(check) || ['hvideo-wifi', 'hvideo-loss'].includes(check);
const need = (text: string, live: Need['live']): Need => {
  if (live !== 'headset' && live !== 'free') throw new Error(`Prerequisites row ${text} has no state.`);
  return { text, live };
};

/**
 * The rows the page reads itself for a test, and the warnings about the chosen app or executable that hold Play, which show
 * below the control that chooses them. The connected Quest is the last row of a headset test; a step over Wi-Fi alone ends
 * on the panel's Wi-Fi row instead.
 */
export function testNeeds(spec: Pick<CheckItem, 'id' | 'family'>, platform: string, part: string, app: App | undefined, exe: TestState['exe']) {
  const warnings: string[] = [], needs: Need[] = [];
  if (spec.id === 'installed-package') {
    if (!exe) warnings.push('Choose an installed Windows executable.');
    needs.push(need('No other package or panel app running', 'free'));
  } else if (!usesCameras(spec)) {
    if (!app) warnings.push('Choose a workspace app.');
    if (spec.id === 'headset-package') {
      if (app && app.id !== 'bundled:ui-kit') warnings.push('Select UI Kit for the embedded package check.');
      needs.push(need('Exactly one Quest connected over USB', 'headset'));
    } else if (platform === 'headset') {
      if (app && !app.manifest?.scripts?.dev) warnings.push('Choose an app with a Dev server script.');
      if (!wifiOnly(spec.id, part)) needs.push(need('Quest connected over USB', 'headset'));
    } else if (platform === 'desktop' && spec.id === 'scene' && app && !app.manifest?.appSettings?.some(v => v.id === 'sceneDetail' && v.type === 'enum')) {
      warnings.push('Select an app with the Scene detail setting.');
    }
  }
  return { needs, warnings };
}
