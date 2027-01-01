// Intent: the captain's "when it done it need to show label not only when selected but overall so i see what was done"
// and "show done green as we have here and show in test also done failed as we have in results". In Debug Tests' step
// list every step keeps its latest result's label, each step its own result as the run saved it, in the badge Results
// shows; All steps shows its own run's outcome, and the running run comes first.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { catalog } from '@xr-build/pc-checks/engine';
import { stepLabels } from '../ui/features/debug/step-labels.ts';
import type { CheckItem, CheckRun, StepOutcome } from '../ui/shared/models/debug-tests.ts';

const spec = (id: string) => (catalog() as CheckItem[]).find(check => check.id === id)!;
const render = spec('render');
let start = Date.now() - 86400000;
/** A saved result as Results lists it; the newest goes first in the list. `steps` is each step's own result. */
const run = (part: string, outcome: CheckRun['outcome'], current: string | null, completed: string[], steps?: Record<string, StepOutcome>, check = 'render'): CheckRun => ({
  id: randomUUID(), check, part, platform: 'headset', app: 'bundled:ui-kit', build: 'unavailable', start: start += 60000, status: 'Done', outcome,
  current, completed, ...(steps ? { steps } : {}), instruction: '', attempt: 1, prompt: null, files: [],
});
const words = (labels: ReturnType<typeof stepLabels>) => Object.fromEntries([...labels].map(([row, label]) => [row, label.word]));

test('Debug Tests labels each step of an All steps run with its own result, not Done up to the last one and Failed on it', () => {
  // The captain's Desktop App launch run: steps 3 and 4 failed, step 5 passed.
  const launch = spec('launch'), steps = { open: 'recorded', reopen: 'recorded', 'stop-launching': 'failed', 'second-press': 'failed', monitors: 'recorded' } as const;
  const labels = stepLabels(launch, [run('all', 'failed', 'monitors', launch.parts.map(part => part.id), steps, 'launch')], null);
  assert.deepEqual([...labels], [['all', { word: 'Failed', tone: 'err' }], ['open', { word: 'Done', tone: 'ok' }], ['reopen', { word: 'Done', tone: 'ok' }],
    ['stop-launching', { word: 'Failed', tone: 'err' }], ['second-press', { word: 'Failed', tone: 'err' }], ['monitors', { word: 'Done', tone: 'ok' }]]);
});

test('Debug Tests labels each step with the newest saved result that reached it', () => {
  const all = run('all', 'failed', 'aa-off', ['auto', 'aa-on'], { auto: 'recorded', 'aa-on': 'recorded', 'aa-off': 'failed' });
  const stopped = run('scale-150', 'stopped', 'scale-150', [], { 'scale-150': 'stopped' });
  const foveation = run('foveation-live', 'recorded', 'foveation-live', ['foveation-live'], { 'foveation-live': 'recorded' });
  assert.deepEqual(words(stepLabels(render, [foveation, stopped, all], null)),
    { all: 'Failed', auto: 'Done', 'aa-on': 'Done', 'aa-off': 'Failed', 'scale-150': 'Stopped', 'foveation-live': 'Done' });
  // Anti-aliasing Off run again on its own, and done this time.
  const again = run('aa-off', 'recorded', 'aa-off', ['aa-off'], { 'aa-off': 'recorded' });
  assert.equal(stepLabels(render, [again, foveation, stopped, all], null).get('aa-off')?.word, 'Done');
  // A newer All steps run stopped on Defaults, its first step: that step and All steps take its outcome, and the steps it
  // never reached keep their older labels.
  const newer = run('all', 'stopped', 'auto', [], { auto: 'stopped' });
  assert.deepEqual(words(stepLabels(render, [newer, again, foveation, stopped, all], null)),
    { all: 'Stopped', auto: 'Stopped', 'aa-on': 'Done', 'aa-off': 'Done', 'scale-150': 'Stopped', 'foveation-live': 'Done' });
  assert.deepEqual(words(stepLabels(render, [], null)), {}, 'a test with no results has no labels');
});

test('Debug Tests keeps Done on each step that did its part when the run is incomplete for what no step measured', () => {
  const ids = render.parts.map(part => part.id), done = Object.fromEntries(ids.map(id => [id, 'recorded' as const]));
  assert.deepEqual(words(stepLabels(render, [run('all', 'incomplete', ids.at(-1)!, ids, done)], null)), { all: 'Incomplete', ...Object.fromEntries(ids.map(id => [id, 'Done'])) });
  assert.deepEqual(words(stepLabels(render, [run('auto', 'incomplete', 'auto', ['auto'], { auto: 'recorded' })], null)), { auto: 'Done' }, 'a step run alone');
  const labels = stepLabels(render, [run('foveation-one', 'incomplete', 'foveation-one', ['foveation-one'], { 'foveation-one': 'incomplete' }), run('all', 'interrupted', 'aa-on', ['auto'], { auto: 'recorded', 'aa-on': 'interrupted' })], null);
  assert.deepEqual([...labels], [['all', { word: 'Interrupted', tone: 'err' }], ['auto', { word: 'Done', tone: 'ok' }], ['aa-on', { word: 'Interrupted', tone: 'err' }], ['foveation-one', { word: 'Incomplete', tone: 'warn' }]]);
});

test('Debug Tests shows a result saved before steps kept their own only on All steps and on a step run alone', () => {
  const older = run('aa-on', 'recorded', 'aa-on', ['aa-on']), all = run('all', 'failed', 'aa-off', ['auto', 'aa-on']);
  // The All steps run reached Defaults, Anti-aliasing On and Off, but its record cannot say which of them failed: they show
  // nothing, and an older result of a step it reached is not shown in its place.
  assert.deepEqual(words(stepLabels(render, [all, older, run('scale-150', 'stopped', 'scale-150', [])], null)), { all: 'Failed', 'scale-150': 'Stopped' });
});

test('Debug Tests puts the running run before the saved results', () => {
  const saved = [run('all', 'recorded', 'live-layer', render.parts.map(part => part.id), Object.fromEntries(render.parts.map(part => [part.id, 'recorded' as const])))];
  const live = { ...run('all', 'running', 'aa-off', ['auto', 'aa-on'], { auto: 'recorded', 'aa-on': 'failed' }), status: 'Running' as const };
  const labels = words(stepLabels(render, saved, live));
  assert.deepEqual([labels.all, labels.auto, labels['aa-on'], labels['aa-off'], labels['scale-150']], ['Running', 'Done', 'Failed', 'Running', 'Done'], 'steps the run has not reached keep their saved labels');
});

test('Debug Tests labels the one step of a one-step test from a run of all its steps', () => {
  const recordings = spec('voice-microphone');
  assert.deepEqual(words(stepLabels(recordings, [run('all', 'failed', null, [], undefined, 'voice-microphone')], null)), { headset: 'Failed' });
  assert.deepEqual(words(stepLabels(recordings, [run('all', 'incomplete', 'headset', ['headset'], { headset: 'recorded' }, 'voice-microphone')], null)), { headset: 'Done' });
});
