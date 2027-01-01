// Intent: the captain's "when it done it need to show label not only when selected but overall so i see what was done".
// In Debug Tests' step list every step keeps its latest result's label: a step run again shows its newest result, a run
// of All steps labels each step it reached, All steps shows its own run's outcome, and the running run comes first.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { catalog } from '@xr-build/pc-checks/engine';
import { stepLabels } from '../ui/features/debug/step-labels.ts';
import type { CheckItem, CheckRun } from '../ui/shared/models/debug-tests.ts';

const spec = (id: string) => (catalog() as CheckItem[]).find(check => check.id === id)!;
const render = spec('render');
let start = Date.now() - 86400000;
/** A saved Headset Render variants result as Results lists it; the newest goes first in the list. */
const run = (part: string, outcome: CheckRun['outcome'], current: string | null, completed: string[], check = 'render'): CheckRun => ({
  id: randomUUID(), check, part, platform: 'headset', app: 'bundled:ui-kit', build: 'unavailable', start: start += 60000, status: 'Done', outcome,
  current, completed, instruction: '', attempt: 1, prompt: null, files: [],
});
const words = (labels: ReturnType<typeof stepLabels>) => Object.fromEntries([...labels].map(([row, label]) => [row, label.word]));

test('Debug Tests labels each step with the newest saved result that reached it', () => {
  const all = run('all', 'failed', 'aa-off', ['auto', 'aa-on']), stopped = run('scale-150', 'stopped', 'scale-150', []);
  const foveation = run('foveation-live', 'recorded', 'foveation-live', ['foveation-live']);
  assert.deepEqual(words(stepLabels(render, [foveation, stopped, all], null)),
    { all: 'Failed', auto: 'Done', 'aa-on': 'Done', 'aa-off': 'Failed', 'scale-150': 'Stopped', 'foveation-live': 'Done' });
  // Anti-aliasing Off run again on its own, and done this time.
  const again = run('aa-off', 'recorded', 'aa-off', ['aa-off']);
  assert.equal(stepLabels(render, [again, foveation, stopped, all], null).get('aa-off')?.word, 'Done');
  // A newer All steps run stopped on Defaults, its first step: that step and All steps take its outcome, and the steps it
  // never reached keep their older labels.
  const newer = run('all', 'stopped', 'auto', []);
  assert.deepEqual(words(stepLabels(render, [newer, again, foveation, stopped, all], null)),
    { all: 'Stopped', auto: 'Stopped', 'aa-on': 'Done', 'aa-off': 'Done', 'scale-150': 'Stopped', 'foveation-live': 'Done' });
  assert.deepEqual(words(stepLabels(render, [], null)), {}, 'a test with no results has no labels');
});

test('Debug Tests labels a step that ended incomplete or interrupted with that outcome, in its own colour', () => {
  const labels = stepLabels(render, [run('foveation-one', 'incomplete', 'foveation-one', ['foveation-one']), run('all', 'interrupted', 'aa-on', ['auto'])], null);
  assert.deepEqual([...labels], [['all', { word: 'Interrupted', tone: 'err' }], ['auto', { word: 'Done', tone: 'neutral' }], ['aa-on', { word: 'Interrupted', tone: 'err' }], ['foveation-one', { word: 'Incomplete', tone: 'warn' }]]);
});

test('Debug Tests puts the running run before the saved results', () => {
  const saved = [run('all', 'recorded', 'live-layer', render.parts.map(part => part.id))];
  const live = { ...run('all', 'running', 'aa-on', ['auto']), status: 'Running' as const };
  const labels = words(stepLabels(render, saved, live));
  assert.deepEqual([labels.all, labels.auto, labels['aa-on'], labels['aa-off']], ['Running', 'Done', 'Running', 'Done'], 'steps the run has not reached keep their saved labels');
});

test('Debug Tests labels the one step of a one-step test from a run of all its steps', () => {
  const recordings = spec('recordings');
  assert.deepEqual(words(stepLabels(recordings, [run('all', 'failed', null, [], 'recordings')], null)), { capture: 'Failed' });
});
