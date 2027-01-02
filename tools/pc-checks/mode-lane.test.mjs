import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadsetLane } from './mode-lane.mjs';
import { MODE_PARTS, matrixResults } from './mode-matrix.mjs';

// The short-run request: only a complete worn sequence has timings. A retained frame lease can keep serving stale data.
for (const advancing of [true, false]) {
  test(`MR → VR → MR ${advancing ? 'keeps live readings' : 'does not benchmark a stale frame lease'}`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 10000 });
    const document = 'ui-kit-document', actions = [], readings = [];
    let mode = 'mr', confirmation = null, seq = 8, dropped = 0;
    const head = () => ({ automatic: true, modeAvailable: true, frameReady: true, frameDocument: document, mode: confirmation,
      frames: { seq, frameRate: 72, bins: [[27, seq * 72]] }, ...(advancing ? {} : { frameDrops: { count: ++dropped, largest: 328, limit: 256 } }) });
    const run = { port: 1, id: 'ui-kit-copy', project: { id: 'ui-kit-copy' }, startedMs: 10000,
      stopAny() {}, async stopRun() { actions.push('stop'); },
      async state() { return { projectId: this.id, phase: 'running', startedMs: this.startedMs, headset: head(), status: { pageFps: 72, frameMs: 13.9 } }; } };
    const api = async (_port, verb, route, body) => {
      if (route.includes('/device?')) return { quest: { name: 'Meta Quest 3', transport: 'usb' }, runtime: { installed: true } };
      if (route.endsWith('/portable-run')) return { receipt: { platform: 'headset' } };
      if (verb === 'GET') return { headset: { modeGeneration: 'ui-kit-output', confirmedMode: { document, requestId: confirmation?.requestId } } };
      confirmation = body.headset.mode; mode = confirmation.mode; actions.push(mode);
    };
    const row = await runHeadsetLane(run, MODE_PARTS[0], 4, () => {}, {
      api, measure: true, context: () => ({ reading: value => readings.push(value) }),
      launchHeadset: async () => { actions.push(mode); return { head: head() }; },
      movable: () => ({ moved: () => false, end() {}, pause(ms) { if (advancing) seq++; t.mock.timers.tick(ms); } }),
      ready: () => true,
      finish: () => { assert.equal(mode, 'mr'); actions.push('question'); },
    });
    assert.deepEqual(actions, ['mr', 'vr', 'mr', 'question', 'stop']);
    assert.equal(row.measured, advancing);
    assert.deepEqual(readings.filter(reading => reading.label === 'Live Output').map(reading => reading.mode), advancing ? ['vr', 'mr'] : []);
    if (!advancing) {
      assert.match(row.gap, /gateway dropped \d+ frame reports over its 256-byte limit \(largest 328 bytes\); the last one the panel received was #8/);
      assert.match(matrixResults([row]).join('\n'), /MR \(at start\): no frame-time reading: XR Build Dev's gateway dropped/);
    }
    assert.deepEqual(row.phases.map(phase => phase.frames?.counts[27] ?? null), advancing ? [144, 144, 144] : [null, null, null]);
  });
}

const quest = { name: 'Meta Quest 3', transport: 'usb' };
async function laneWith({ runtime, launchHeadset }) {
  const actions = [];
  const run = { port: 1, id: 'copy', project: { id: 'copy' }, startedMs: 1, stopAny() {}, async stopRun() { actions.push('stop'); }, async state() { return { projectId: 'copy', phase: 'running', startedMs: 1 }; } };
  const api = async (_port, _verb, route) => route.includes('/device?') ? { quest, runtime } : { receipt: {} };
  const row = await runHeadsetLane(run, MODE_PARTS[0], 4, () => {}, { api, measure: true, context: () => ({ reading() {}, advance: null }),
    launchHeadset: (...args) => { actions.push('launch'); return launchHeadset(...args); }, movable: () => ({ moved: () => false, end() {}, pause() {} }),
    ready: () => { actions.push('put on the headset'); return true; } });
  return { row, actions };
}

test('an XR Build Dev that could not be verified is refused before any launch, with its reason', async () => {
  const { row, actions } = await laneWith({ runtime: { installed: false, unverified: true, reason: 'XR Build Dev could not be checked: Java JDK is not installed' } });
  assert.match(row.skipped, /Java JDK is not installed\. See Prerequisites/);
  assert.deepEqual(actions, []);
});

test('a Play that falls back to Meta Browser stops the test before the headset is put on, with the reason', async () => {
  const fellBack = Object.assign(new Error('Play opened Meta Browser, and this test measures XR Build Dev only. XR Build Dev not used: Java JDK is not installed.'), { fellBack: true });
  const { row, actions } = await laneWith({ runtime: { installed: true }, launchHeadset: async (_run, _body, _api, _sleep, _previous, wait) => { assert.equal(wait.automaticOnly, true); throw fellBack; } });
  assert.equal(row.skipped, fellBack.message);
  assert.deepEqual(actions, ['launch', 'stop']);
});

test('cleanup never stops a replacement run of the same app', async () => {
  const actions = [];
  const run = { port: 1, id: 'copy', project: { id: 'copy' }, startedMs: 1, stopAny() {}, async stopRun() { actions.push('stop'); },
    async state() { return { projectId: 'copy', startedMs: 2, phase: 'running', headset: { frameReady: true, frameDocument: 'new' } }; } };
  const api = async (_port, _method, route) => route.includes('/device?') ? { quest, runtime: { installed: true } } : { receipt: {} };
  await assert.rejects(runHeadsetLane(run, MODE_PARTS[0], 4, () => {}, { api, context: () => ({}), measure: false,
    launchHeadset: async () => ({ head: { automatic: true, frameDocument: 'old' } }), movable: () => ({ moved: () => false, end() {} }) }), /session ended/);
  assert.deepEqual(actions, []);
});
