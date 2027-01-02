// The Debug Tests split from a longer test so that each takes at most five minutes from Play (durations.mjs). A split
// test runs some of its family's steps, in the family's order, with the family's runner, substeps and Prerequisites. The
// family keeps its id for its first test, so the results saved before the split stay with that test.

/**
 * Each split test by id: its family, the family steps its All steps runs, and what the Debug Tests list and the log show
 * for it. `number` is given only to a test with a new id; the family's first test keeps the family's number.
 */
export const SPLITS = Object.freeze({
  connection: { family: 'connection', parts: ['cable'], title: 'Quest connection by cable', minutes: 3,
    about: () => 'sleeps, wakes and reads the Quest over adb itself, and reads the Run badge, adb and the Quest\'s power every 3 s through idle, sleep, wake and Play on the cable' },
  'connection-wifi': { family: 'connection', parts: ['recovery', 'wifi'], number: 28, title: 'Quest connection over Wi-Fi', minutes: 4,
    about: () => 'reads the Run badge, adb and the Quest\'s power every 3 s through Cable after Wi-Fi with the cable left in, then the unplug, Play on a sleeping Quest, the unworn app and the replug over Wi-Fi' },
  shake: { family: 'shake', parts: ['no-layer', 'sync-on'], title: 'Hand shake by speed: Sync', minutes: 3,
    about: () => '2 variants of the hand\'s path to the screen, 60 s each with the hand timeline: no layer with Sync off and on' },
  'shake-smoothing': { family: 'shake', parts: ['smoothing-0', 'smoothing-50', 'smoothing-100'], number: 31, title: 'Hand shake by speed: Smoothing', minutes: 5,
    about: () => '3 variants of the hand\'s path to the screen, 60 s each with the hand timeline: Smoothing at Prediction 0%, 50% and 100%, with Sync off' },
  render: { family: 'render', parts: ['auto', 'aa-on', 'aa-off', 'scale-150', 'live-layer'], title: 'Headset Render: Anti-aliasing and Render scale', minutes: 3,
    about: s => `starts the test copy of the app on the Quest at Defaults, Anti-aliasing On and Off and Render scale 150%, reads back what the session really uses and holds each for ${s} s, then changes Anti-aliasing and Render scale while one copy runs` },
  'render-foveation': { family: 'render', parts: ['foveation-live', 'foveation-one', 'foveation-off', 'foveation-on'], number: 30, title: 'Headset Render: Foveation', minutes: 3,
    about: s => `starts the test copy of the app on the Quest once per Foveation variant, reads back what the session really uses and holds each for ${s} s, and changes Foveation while it runs, traced with Meta's GPU profiler at each value` },
  turn: { family: 'turn', parts: ['trt'], title: 'Turn wait on TensorRT', batch: true, minutes: 5,
    about: () => 'replays the newest Camera recording on TensorRT with the turn wait off, then on' },
  'turn-cuda': { family: 'turn', parts: ['cuda'], number: 32, title: 'Turn wait on CUDA', batch: true, minutes: 5,
    about: () => 'replays the newest Camera recording on CUDA with the turn wait off, then on' },
  'turn-compare': { family: 'turn', parts: ['windows'], number: 36, title: 'Turn wait measurement check', batch: true, minutes: 21,
    about: () => 'compares 40 and 60 seconds on both engines and checks that a replay stops at its deadline' },
  tune: { family: 'tune', parts: ['1-tensorrt'], title: 'Tracker tuning: Fresh frames on TensorRT', minutes: 5,
    about: () => 'replays the newest Camera recording on TensorRT with fresh frames off, then on, and says whether to keep the setting' },
  'tune-fresh-cuda': { family: 'tune', parts: ['1-cuda'], number: 33, title: 'Tracker tuning: Fresh frames on CUDA', minutes: 5,
    about: () => 'replays the newest Camera recording on CUDA with fresh frames off, then on, and says whether to keep the setting' },
  'tune-sweep-tensorrt': { family: 'tune', parts: ['2-tensorrt'], number: 34, title: 'Tracker tuning: Search, depth and smoothing on TensorRT', batch: true, minutes: 36,
    about: () => 'replays the newest Camera recording 14 times on TensorRT, with the second-hand search, depth sample and smoothing variants at two tracking rates, and says whether to keep each setting' },
  'tune-sweep-cuda': { family: 'tune', parts: ['2-cuda'], number: 35, title: 'Tracker tuning: Search, depth and smoothing on CUDA', batch: true, minutes: 36,
    about: () => 'replays the newest Camera recording 14 times on CUDA, with the second-hand search, depth sample and smoothing variants at two tracking rates, and says whether to keep each setting' },
  hvideo: { family: 'hvideo', parts: ['cable'], title: 'Headset video probe: Cable', minutes: 4,
    about: () => 'tries Meta\'s capture service for a video on the Quest over the cable in MR and VR, copies each clip, reads its size, frame rate, length and eyes, and removes it from the Quest only after a verified copy; nothing here is a product capture route' },
  'hvideo-wifi': { family: 'hvideo', parts: ['wifi'], number: 38, title: 'Headset video probe: Wi-Fi', minutes: 4,
    about: () => 'tries Meta\'s capture service for a video on the Quest over Wi-Fi in MR and VR, copies each clip, reads its size, frame rate, length and eyes, and removes it from the Quest only after a verified copy' },
  'hvideo-cap': { family: 'hvideo', parts: ['cap'], number: 39, title: 'Headset video probe: Recording cap', minutes: 5,
    about: () => 'records over the cable until the Quest stops by itself or 182 s pass, and says when it ended, whether a new clip began and whether each clip plays' },
  'hvideo-near-cap': { family: 'hvideo', parts: ['near-cap'], number: 40, title: 'Headset video probe: Stop near the cap', minutes: 5,
    about: () => 'records over the cable and presses Stop at 177 s, near the 180 s cap, and says whether the clip is whole and playable' },
  'hvideo-loss': { family: 'hvideo', parts: ['loss'], number: 41, title: 'Headset video probe: Wi-Fi drop', minutes: 3,
    about: () => 'records over Wi-Fi, drops the link mid-recording, restores it, and says whether the clip is playable' },
  'pointer-input': { family: 'pointer-input', parts: ['pointer'], title: 'Live Pointer', minutes: 4,
    about: () => 'starts the test copy of the app on the Quest, changes the Controller switch, Ray pointer\'s and Dot\'s Modes and the pointer\'s look while it runs, asks what you see after each change, and checks the saved values after Stop' },
  'pointer-models': { family: 'pointer-input', parts: ['models', 'input'], number: 29, title: 'Realistic models and Live Input', minutes: 3,
    about: () => 'starts the test copy of the app on the Quest once per step, asks whether the controller models move and the dot sits on the panel from three heights, then changes Input while it runs and asks what you see after each change' },
});

/** The family whose runner, substeps and Prerequisites a test uses: its own id unless it is split. */
export const familyOf = id => SPLITS[id]?.family ?? id;

/** Whether the All steps of test `id` runs family step `part`: every step of a test that is not split. */
export const runsStep = (id, part) => !SPLITS[id] || SPLITS[id].parts.includes(part);

/**
 * The checks with each split family replaced by its tests, in the family's place. Every check keeps the number it had
 * before (its place in `checks` unless it names one), so a split never renumbers the tests after it.
 */
export function withSplits(checks) {
  return checks.flatMap((check, index) => {
    const number = check.number ?? index + 1, tests = Object.entries(SPLITS).filter(([, split]) => split.family === check.id);
    if (!tests.length) return [{ ...check, number }];
    return tests.map(([id, { family, parts, ...shown }]) => ({ ...check, ...shown, id, family, number: shown.number ?? number }));
  });
}
