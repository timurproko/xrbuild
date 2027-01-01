import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadsetLane } from './mode-lane.mjs';
import { MODE_PARTS } from './mode-matrix.mjs';

// The short-run request: only a complete worn sequence has timings. A retained frame lease can keep serving stale data.
for (const advancing of [true, false]) {
  test(`MR → VR → MR ${advancing ? 'keeps live readings' : 'does not benchmark a stale frame lease'}`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 10000 });
    const document = 'ui-kit-document', actions = [], readings = [];
    let mode = 'mr', confirmation = null, seq = 8;
    const head = () => ({ automatic: true, modeAvailable: true, frameReady: true, frameDocument: document, mode: confirmation,
      frames: { seq, frameRate: 72, bins: [[27, seq * 72]] } });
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
    assert.deepEqual(row.phases.map(phase => phase.frames?.counts[27] ?? null), advancing ? [144, 144, 144] : [null, null, null]);
  });
}
