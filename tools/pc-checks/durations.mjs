// How long each Debug Test's All steps takes from Play to its result, and the waits it declares, against the five-minute
// limit a test in the headset may take (docs/pc-checks.md, Time limit). durations.test.mjs holds every test to it.
import { videoWaits } from './video-check.mjs';
import { HANDS_S, HANDS_POLLS } from './recordings-check.mjs';
import { catalog } from './engine.mjs';
import { WAKE_WAIT_S } from './wake.mjs';
import { SERVING_S } from './headset-package.mjs';
import { TIMES } from './connection.mjs';
import { RENDER_VARIANTS } from './summaries.mjs';
import { TAKE_S } from './webxr-hands-check.mjs';
import { partsFor, stepsOf } from './parts.mjs';
import { SPLITS } from './splits.mjs';
import { REPLAY_CASE_LIMIT_S } from './replay-cases.mjs';
import { videoWaits as probeWaits, videoWorstS as probeWorstS } from './headset-video-check.mjs';

/** The most a test's All steps may take from Play to its result, and the most its declared waits may add up to. */
export const LIMIT_S = 300;

/**
 * The waits each test declares beyond the holds the catalog lists for its steps: fixed pauses, and waits that end on a
 * reading counted at their limit, as a run waits when that reading does not come. A wait that only ends the test with a
 * failure is not one. Read from the constants the checks run with, so a longer wait shows here.
 */
const hold = id => catalog().find(check => check.id === id).parts[0].seconds;
/** The live changes of the Render variants test `id` runs, each its own step in the family's order. */
const liveChanges = id => partsFor(id).reduce((n, part) => n + (RENDER_VARIANTS[stepsOf('render').findIndex(step => step.id === part.id)].live?.length ?? 0), 0);
const EXTRA = {
  recordings: [['Hands capture and readback', HANDS_S + HANDS_POLLS / 2]],
  'recorder-video': [['Video rates, display and clip settlement', videoWaits]],
  hvideo: probeWaits('cable'), 'hvideo-wifi': probeWaits('wifi'),
  // Delay, Present and Shake hold each step's timeline 62 s, 2 s past the 60 s the catalog shows for it.
  delay: [['Delay timeline margin', 2]],
  present: [['Timeline margins', 2 * 2]],
  shake: [['Timeline margins', partsFor('shake').length * 2]],
  'shake-smoothing': [['Timeline margins', partsFor('shake-smoothing').length * 2]],
  // Mode holds MR at the start, then VR and MR again; the catalog lists the first.
  mode: [['VR and MR again', 2 * hold('mode')]],
  environment: [['Second variant', hold('environment')]],
  // Render also holds after each live change, beyond each variant's own hold.
  render: [['After each live change', liveChanges('render') * hold('render')]],
  'render-foveation': [['After each live change', liveChanges('render-foveation') * hold('render-foveation')]],
  'webxr-hands': [['Browser takes', TAKE_S.browser + TAKE_S.ending], ['Quest takes, VR and MR on each link', 4 * TAKE_S.quest]],
  // The wait with the app open ends a minute after adb reads the Quest asleep; an unattended run waits it all.
  wake: [['Falls asleep, up to', WAKE_WAIT_S.asleep], ['Off the head with the app open, up to', WAKE_WAIT_S.again]],
  // Cable waits for the Quest's own sleep twice: before the wake, and with the app open before the look.
  connection: [['Cable readings', TIMES.lagS + TIMES.idleS + TIMES.legS + TIMES.lagS + TIMES.legS], ['Asleep, up to, twice', 2 * TIMES.sleepS]],
  // The unplug is not one: a cable still in after its wait stops the step.
  'connection-wifi': [['Wi-Fi selected with the cable in', 3 * TIMES.pollMs / 1000], ['Asleep over Wi-Fi, up to', TIMES.sleepS], ['Wi-Fi alone', TIMES.wifiAloneS],
    ['Unworn with the app open', TIMES.unwornS], ['Plug back, up to', TIMES.replugS]],
};

/** Every wait a test's All steps declares, in seconds: the catalog's step holds and its other waits. */
export function declaredWaits(id) {
  const spec = catalog().find(check => check.id === id);
  if (!spec) throw new Error(`Unknown test ${id}`);
  if (SPLITS[id]?.batch) return [['Replay case deadline', REPLAY_CASE_LIMIT_S]];
  return [...spec.parts.filter(part => part.seconds).map(part => [part.name, part.seconds]), ...(EXTRA[id] ?? [])];
}

/**
 * Each test's All steps from Play to its result, in seconds, with the Prerequisites ready: its waits plus the launches,
 * readings, replays and wearer answers measured or estimated from its last runs. For a replay batch, one case is one test.
 */
export const EXPECTED_S = {
  hands: 85, delay: 89, sync: 127, record: 40, eyewidth: 160, turn: 150, 'turn-cuda': 150, 'turn-compare': 150, tune: 300, 'tune-fresh-cuda': 300,
  'tune-sweep-tensorrt': 152, 'tune-sweep-cuda': 152, scene: 203, cameraview: 175, present: 177,
  headset: 95, shake: 181, 'shake-smoothing': 269, handpresets: 133, render: 176, 'render-foveation': 168, wake: 258, 'headset-package': 270, mode: 89, inputs: 245,
  'installed-package': 85, recordings: 38, 'recorder-video': 235, hvideo: probeWorstS('cable'), 'hvideo-wifi': probeWorstS('wifi'), eyes: 95, 'webxr-hands': 144, handlook: 177, launch: 138, connection: 178, 'connection-wifi': 227,
  environment: 180, 'voice-microphone': 73, 'voice-quest': 270, 'pointer-input': 234, 'pointer-models': 161,
};

/**
 * The tests whose All steps still take longer than LIMIT_S, each with the split that brings every part under it. Each is
 * split in its own change; a test leaves this list when it is, and durations.test.mjs fails while one here fits already.
 */
export const OVER_LIMIT = {};
