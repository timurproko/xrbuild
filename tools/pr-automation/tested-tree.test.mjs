// Intent: brief item (2), a push to main skips the heavy jobs only when its tree already passed on its merged pull request.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEAVY_JOBS, outputsFor, passedEveryHeavyJob, selectSkipRun } from './tested-tree.mjs';

const greenJobs = [
  { name: 'Changes', conclusion: 'success' },
  { name: 'Name guard', conclusion: 'success' },
  { name: 'Node tests', conclusion: 'success' },
  ...Array.from({ length: 6 }, (_, index) => ({ name: `Node tests (control-panel ${index + 1}/6)`, conclusion: 'success' })),
  { name: 'Embedded public boundaries', conclusion: 'success' },
  { name: 'Public build targets and leak gates', conclusion: 'success' },
  { name: 'CI required', conclusion: 'success' },
];

const run = (id, { jobs = greenJobs, tree = 'tree-A' } = {}) => ({ id, jobs: () => jobs, tree: () => tree });

test('the heavy job names are the ones ci.yml reports, one per shard', () => {
  assert.deepEqual(HEAVY_JOBS, [
    'Node tests',
    'Node tests (control-panel 1/6)',
    'Node tests (control-panel 2/6)',
    'Node tests (control-panel 3/6)',
    'Node tests (control-panel 4/6)',
    'Node tests (control-panel 5/6)',
    'Node tests (control-panel 6/6)',
    'Embedded public boundaries',
  ]);
});

test('a run whose heavy job was skipped never qualifies, even when CI required passed', () => {
  const skipped = greenJobs.map(job => job.name === 'Embedded public boundaries' ? { ...job, conclusion: 'skipped' } : job);
  assert.equal(passedEveryHeavyJob(skipped), false);
  assert.equal(passedEveryHeavyJob(greenJobs.filter(job => job.name !== 'CI required')), false);
  assert.equal(passedEveryHeavyJob(greenJobs), true);
});

test('an equal tree on the newest qualifying pull request run skips the heavy jobs and names that run', () => {
  assert.equal(selectSkipRun('tree-A', [run(41)]), 41);
});

test('a differing tree runs everything, even when an older run had the same tree', () => {
  assert.equal(selectSkipRun('tree-B', [run(42, { tree: 'tree-A' }), run(41, { tree: 'tree-B' })]), null);
});

test('a newer run that failed is passed over for the older run that passed', () => {
  const failed = greenJobs.map(job => job.name === 'CI required' ? { ...job, conclusion: 'failure' } : job);
  assert.equal(selectSkipRun('tree-A', [run(43, { jobs: failed }), run(41)]), 41);
});

test('a run without its tested-tree artifact is not evidence and runs everything when none is left', () => {
  assert.equal(selectSkipRun('tree-A', [run(44, { tree: null })]), null);
  assert.equal(selectSkipRun('tree-A', [run(44, { tree: null }), run(41)]), 41);
});

test('no candidate runs everything', () => {
  assert.equal(selectSkipRun('tree-A', []), null);
});

test('a skip writes skipped heavy outputs and the run that passed', () => {
  assert.deepEqual(outputsFor(41), { node: 'false', embedded: 'false', tree_run: '41' });
});

test('a lookup failure writes the outputs that run every job', () => {
  assert.deepEqual(outputsFor(null), { node: 'true', embedded: 'true' });
});
