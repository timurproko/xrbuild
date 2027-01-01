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
