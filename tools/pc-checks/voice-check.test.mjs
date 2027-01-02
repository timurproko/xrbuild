import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRAME_BUDGET_MS, freeMemoryMb, readingMessage, voiceQuestResults } from './voice-check.mjs';
import { CHECKS, catalog } from './engine.mjs';
import { preparationFor, prerequisitesFor } from './parts.mjs';
import { buildNeedsFor } from './build-needs.mjs';
import { launchHeadset } from './immersive.mjs';

test('a reading is shown as a name and a value', () => {
  assert.equal(readingMessage({ name: 'Frame time idle median', value: 11.2, unit: 'ms' }), 'Frame time idle median: 11.2 ms');
  assert.equal(readingMessage({ name: 'Model device', value: 'WebGPU' }), 'Model device: WebGPU');
});

test('frame times are compared with the 72 Hz budget and replies are reported without a bar', () => {
  assert.equal(FRAME_BUDGET_MS, 13.9);
  const lines = voiceQuestResults([
    { name: 'Frame time idle median', value: 11.2, unit: 'ms' }, { name: 'Frame time idle p95', value: 15.3, unit: 'ms' },
    { name: 'Reply time en', value: 1800, unit: 'ms' }, { name: 'Commands model load', value: 5200, unit: 'ms' },
  ], { 'Free memory before': 2100, 'Free memory after close': null });
  assert.ok(lines.includes('  Frame time idle median: 11.2 ms (72 Hz budget 13.9 ms: within)'));
  assert.ok(lines.includes('  Frame time idle p95: 15.3 ms (72 Hz budget 13.9 ms: over)'));
  assert.ok(lines.includes('  Reply time en: 1800 ms'), 'no bar on a reply time');
  assert.ok(lines.includes('  Commands model load: 5200 ms'));
  assert.ok(lines.includes('  Free memory before: 2100 MB') && lines.includes('  Free memory after close: not read'));
});

test('the free memory is read from the Quest\'s meminfo', () => {
  assert.equal(freeMemoryMb('Total RAM: 5,903,000K\n Free RAM: 2,150,400K (x)'), 2100);
  assert.equal(freeMemoryMb('no such line'), null);
  assert.equal(freeMemoryMb(null), null);
});

test('the test is a Debug Tests headset test whose Prerequisites build the copy, list the model files and end on the Quest', () => {
  const check = CHECKS.find(c => c.id === 'voice-quest');
  assert.equal(check.debugOnly, true);
  assert.ok(check.minutes <= 5);
  assert.deepEqual(catalog().find(c => c.id === 'voice-quest').platforms, ['headset']);
  assert.deepEqual(catalog().find(c => c.id === 'voice-quest').parts.map(p => p.id), ['automatic', 'spoken']);
  assert.deepEqual(preparationFor('voice-quest', 'headset'), ['app-copy']);
  assert.deepEqual(buildNeedsFor('voice-quest'), ['voice-models']);
  assert.deepEqual(prerequisitesFor('voice-quest', 'headset'), ['adb', 'xr-build-dev', 'voice-models'], 'the connected Quest is the last row the panel lists');
});

test('a Quest that draws no first frame goes on once the page reports, and ends at once when the page never loaded', async () => {
  const cancels = [];
  const api = async (_port, method, url, body) => {
    if (url.endsWith('/headset-run-cancel')) { cancels.push(body.attempt); return { cancelled: true, started: false, job: null }; }
    if (url.endsWith('/headset-run')) return new Promise(() => {});
    return { state: { phase: 'running', projectId: 'voice', startedMs: 1, headset: { frameReady: false, stage: 'immersive' } }, log: [] };
  };
  const run = { port: 1, id: 'voice', project: { id: 'voice' }, waiting() {}, state: async () => ({}) };
  const wait = { drawn: 'App open', undrawnMs: 0, settle: async () => {} };
  const on = await launchHeadset(run, { mode: 'dev', connection: 'cable' }, api, async () => {}, undefined, { ...wait, undrawn: async () => true });
  assert.equal(on.head, null);
  assert.deepEqual(cancels, [], 'a launch the page reports from is not cancelled');
  await assert.rejects(launchHeadset(run, { mode: 'dev', connection: 'cable' }, api, async () => {}, undefined, { ...wait, undrawn: async () => { throw new Error('The page did not load in 60 s, so nothing was measured.'); } }), /did not load in 60 s/);
  assert.equal(cancels.length, 1, 'a page that never loaded cancels the launch');
});
