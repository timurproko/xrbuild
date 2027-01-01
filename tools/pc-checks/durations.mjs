// How long each Debug Test's All steps takes from Play to its result, and the waits it declares, against the five-minute
// limit a test in the headset may take (docs/pc-checks.md, Time limit). durations.test.mjs holds every test to it.
import { catalog } from './engine.mjs';
import { WAKE_WAIT_S } from './wake.mjs';
import { SERVING_S } from './headset-package.mjs';
import { TIMES } from './connection.mjs';
import { RENDER_VARIANTS } from './summaries.mjs';
import { TAKE_S } from './webxr-hands-check.mjs';
import { VIDEO_FORMATS, WAIT_S } from './recordings-check.mjs';

/** The most a test's All steps may take from Play to its result, and the most its declared waits may add up to. */
export const LIMIT_S = 300;

/**
 * The waits each test declares beyond the holds the catalog lists for its steps: fixed pauses, and waits that end on a
 * reading counted at their limit, as a run waits when that reading does not come. A wait that only ends the test with a
 * failure is not one. Read from the constants the checks run with, so a longer wait shows here.
 */
const hold = id => catalog().find(check => check.id === id).parts[0].seconds;
const EXTRA = {
  // Delay, Present and Shake hold each step's timeline 62 s, 2 s past the 60 s the catalog shows for it.
  delay: [['Delay timeline margin', 2]],
  present: [['Timeline margins', 2 * 2]],
  shake: [['Timeline margins', 5 * 2]],
  // Mode holds MR at the start, then VR and MR again; the catalog lists the first.
  mode: [['VR and MR again', 2 * hold('mode')]],
  // Render also holds after each live change, beyond each variant's own hold.
  render: [['After each live change', RENDER_VARIANTS.reduce((n, v) => n + (v.live?.length ?? 0), 0) * hold('render')]],
  // Hands records for 5 s and reads the take back; Video reads the page rate for 10 s on every format in 2D and 3D, then waits through the resize and the app end, and through a Start that got no answer.
  recordings: [['Hands recording', WAIT_S.hands], ['Hands read-back polls', WAIT_S.handsRead], ['Video page rates, each format in 2D and 3D', VIDEO_FORMATS * 2 * WAIT_S.rate.reduce((n, x) => n + x, 0)], ['Display reaching each view, up to', VIDEO_FORMATS * 2 * (WAIT_S.view - 1)], ['Resize and app end', WAIT_S.resize[0] + WAIT_S.resize[1] + WAIT_S.end], ['Settling after each, up to', 2 * WAIT_S.settle], ['Closing the app, up to', WAIT_S.close], ['A Start without an answer, up to', WAIT_S.lost], ['Teardown, up to', WAIT_S.teardown]],
  'webxr-hands': [['Browser takes', TAKE_S.browser + TAKE_S.ending], ['Quest takes, VR and MR on each link', 4 * TAKE_S.quest]],
  wake: [['Falls asleep, up to', WAKE_WAIT_S.asleep], ['Off the head with the app open', WAKE_WAIT_S.again]],
  connection: [['Cable readings', TIMES.lagS + TIMES.idleS + TIMES.legS + TIMES.lagS + TIMES.legS], ['Asleep, up to', TIMES.sleepS], ['Wi-Fi alone', TIMES.wifiAloneS], ['Unplug, up to', TIMES.unplugS], ['Plug back, up to', TIMES.replugS]],
};

/** Every wait a test's All steps declares, in seconds: the catalog's step holds and its other waits. */
export function declaredWaits(id) {
  const spec = catalog().find(check => check.id === id);
  if (!spec) throw new Error(`Unknown test ${id}`);
  return [...spec.parts.filter(part => part.seconds).map(part => [part.name, part.seconds]), ...(EXTRA[id] ?? [])];
}

/**
 * Each test's All steps from Play to its result, in seconds, with the Prerequisites ready: its waits plus the launches,
 * readings, replays and wearer answers measured or estimated from its last runs. Recorder's is its own limit: every wait from Play, launch included, ends by 285 s, and its result follows.
 */
export const EXPECTED_S = {
  hands: 85, delay: 89, sync: 127, record: 40, eyewidth: 140, turn: 640, tune: 5440, scene: 203, cameraview: 175, present: 177,
  headset: 95, shake: 445, handpresets: 133, render: 339, wake: 318, 'headset-package': 250, mode: 79, inputs: 235,
  'installed-package': 85, recordings: WAIT_S.limit + 5, eyes: 95, 'webxr-hands': 144, handlook: 177, launch: 138, connection: 400,
  'voice-microphone': 63, 'pointer-input': 390,
};

/**
 * The tests whose All steps still take longer than LIMIT_S, each with the split that brings every part under it. Each is
 * split in its own change; a test leaves this list when it is, and durations.test.mjs fails while one here fits already.
 */
export const OVER_LIMIT = {
  tune: 'Split by engine and setting: each TensorRT or CUDA comparison runs on its own, from one kept recording.',
  turn: 'Split into Record (0:40), TensorRT (5:00) and CUDA (5:00), the replays reading a kept recording.',
  shake: 'Split into Sync (3:01) and Smoothing (4:29).',
  connection: 'Split into Cable (2:58) and Wi-Fi with recovery (3:47).',
  'pointer-input': 'Split into Live Pointer (3:54) and Models with Live Input (2:41).',
  render: 'Split into Anti-aliasing with Render scale (2:56) and Foveation (2:48).',
  wake: 'End the 4-minute wait once adb reads the Quest asleep and a minute has passed, or split into Cable (1:08) and the sleep (4:43).',
};
