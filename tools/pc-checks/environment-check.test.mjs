import assert from 'node:assert/strict';
import { test } from 'node:test';
import { environmentCheck, environmentResults } from './environment-check.mjs';
import { partsFor, preparationFor } from './parts.mjs';
import { catalog, CHECKS } from './engine.mjs';

const packages = { color: { bytes: 100 }, hdr: { bytes: 250 } };
const histogram = () => ({ counts: [...Array(24).fill(0), 40, ...Array(176).fill(0)], frameRate: 72 });

test('one headset comparison declares both package builds before Play', () => {
  assert.deepEqual(partsFor('environment'), [{ id: 'compare', name: 'Color and HDR' }]);
  assert.deepEqual(preparationFor('environment', 'headset'), ['app-copy', 'environment-color-package', 'environment-hdr-package']);
  assert.ok(catalog().some(check => check.id === 'environment' && check.platforms.includes('headset')));
  assert.ok(CHECKS.find(check => check.id === 'environment').minutes <= 5);
});

test('the log distinguishes package sizes, load timing and missing readings', () => {
  const text = environmentResults([{ id: 'color', launchMs: 100, frames: histogram() }, { id: 'studio', launchMs: 120, loadMs: 43, frames: histogram() }], packages).join('\n');
  assert.match(text, /Color package: 100 bytes/); assert.match(text, /HDR Studio package: 250 bytes/); assert.match(text, /Package delta: 150 bytes/);
  assert.match(text, /Color: Dev server launch to first observed frame 100 ms; frame time p50/);
  assert.match(text, /HDR Studio: Dev server launch to first observed frame 120 ms; frame time p50.*HDR load 43 ms/);
  const missing = environmentResults([], {}).join('\n');
  assert.match(missing, /Color package: missing/); assert.match(missing, /HDR Studio: Dev server launch to first observed frame missing; frame time missing; HDR load missing/);
});

test('both technical samples are off-head; the HDR look is last and ownership is checked', async () => {
  const actions = [], state = { projectId: 'copy', startedMs: 4, phase: 'running', headset: { frameReady: true, frameDocument: 'doc', environmentSession: 1, environmentLoadMs: 35 } };
  const run = { project: { id: 'copy' }, startedMs: 4, wear: { begin() { actions.push('wear'); }, end() { actions.push('remove'); } }, state: async () => state,
    async runHeadsetLane(_lane, _seconds, _step, opts) { actions.push(opts.launch.testEnvironment); assert.equal(opts.offHead, true); await opts.during('vr', 'VR', { moved: () => false }); return { drawn: true, stillRunning: true, launchMs: 42 }; } };
  const result = await environmentCheck(run, { prepared: { environmentPackages: packages } }, { step() {}, begin: () => true, withRelaunch: (_run, action) => action(), answer: true,
    sample: async (_run, _document, _seconds, _next, _then, session) => { assert.equal(session, 1); actions.push('sample'); return { frames: histogram() }; },
    ask: async () => { actions.push('ask'); return 'Yes'; } });
  assert.deepEqual(actions, ['color', 'sample', 'studio', 'sample', 'wear', 'ask', 'remove']);
  assert.deepEqual(result.faults, []); assert.deepEqual(result.missing, []);
  state.headset.environmentSession = 2;
  const bad = { ...run, async runHeadsetLane(_lane, _seconds, _step, opts) { await opts.during('vr', 'VR', { moved: () => false }); return { drawn: true, stillRunning: true }; } };
  await assert.rejects(environmentCheck(bad, { prepared: { environmentPackages: packages } }, { step() {}, begin: () => true, withRelaunch: (_run, action) => action(),
    sample: async () => { state.headset.environmentSession++; return { frames: histogram() }; } }), /session changed while sampling/);
});

test('a stopped launch runs cancellation in its cleanup scope', async () => {
  const { launchHeadset } = await import('./immersive.mjs');
  let cleaning = false, cancelled = false;
  const run = { port: 1, id: 'copy', project: { id: 'copy' }, waiting() {}, state: async () => ({ phase: 'idle' }) };
  const api = async (_port, method, route) => {
    if (method === 'POST' && route.endsWith('/headset-run')) return new Promise(() => {});
    if (route.endsWith('/headset-run-cancel')) { assert.equal(cleaning, true); cancelled = true; return { cancelled: true }; }
    return { state: { phase: 'idle' } };
  };
  const result = await launchHeadset(run, { mode: 'dev', connection: 'cable' }, api, async () => {}, undefined,
    { drawn: 'Ready', moved: () => true, cleanup: async work => { cleaning = true; try { return await work(); } finally { cleaning = false; } } });
  assert.equal(result.head, null); assert.equal(cancelled, true);
});

test('a histogram from an earlier session cannot be sampled', async t => {
  const { sampleHold } = await import('./mode-lane.mjs');
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const run = { project: { id: 'copy' }, startedMs: 1, state: async () => ({ projectId: 'copy', startedMs: 1, phase: 'running', headset: { frameReady: true, frameDocument: 'doc', environmentSession: 3 } }) };
  await assert.rejects(sampleHold(run, 'doc', 4, { moved: () => false, pause: ms => t.mock.timers.tick(ms) }, 'Done', 1), /stopped drawing/);
});

test('regressing frame counts are missing, not a histogram', async t => {
  const { sampleHold } = await import('./mode-lane.mjs');
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  let seq = 0;
  const run = { project: { id: 'copy' }, startedMs: 1, state: async () => ({ projectId: 'copy', startedMs: 1, phase: 'running', headset: { frameReady: true, frameDocument: 'doc', environmentSession: 1,
    frames: { seq: ++seq, bins: [[24, seq === 2 ? 5 : 2]], frameRate: 72 } } }) };
  const result = await sampleHold(run, 'doc', 4, { moved: () => false, pause: ms => t.mock.timers.tick(ms) }, 'Done', 1);
  assert.equal(result.frames, null);
});
