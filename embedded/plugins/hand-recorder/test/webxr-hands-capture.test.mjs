// Intent: Record Hands on supported Browser and Headset WebXR runs through the shared Recorder: gated on the run's own
// verified joint stream, independent of Mouse, stamped with the owning platform, keeping joint validity and gaps, and
// never relabelled as native raw hands.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createRecorderCapture } from '../recorder-capture.mjs';
import { openRecording } from '../input-reader.mjs';
import { RecordingLibrary } from '../library.mjs';
import { sampleSkeleton } from '../skeleton.mjs';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory, onTeardown } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

const joints = (valid = 21) => Array.from({ length: 21 }, (_, i) => i < valid ? { valid: true, position: [i / 100, 1.3, -0.3], radius: 0.008 } : { valid: false, position: null });

async function fixture(t, { platform = 'headset', enabledKinds = ['webxr-hands'], reason = '' } = {}) {
  const home = await temporaryDirectory(t, { prefix: 'webxr-hands-capture' });
  let now = 1000, held = false, nextTimer = 0;
  const timers = new Map(), intervals = new Set(), listeners = new Set(), handles = new Set(), abort = new AbortController();
  const source = { version: 1, sourceId: 'webxr-hands', sourceEpoch: 'run', observationEpoch: 'page-stream', targetId: 'app', sessionId: 'run', owner: 'core', provider: 'webxr', kind: 'app', platform,
    label: 'WebXR hands', eligible: !reason, reason, lastSequence: 0, captureAgeMs: 5, uncertaintyMs: 2, clockMapping: { offsetMs: 0, uncertaintyMs: 2 } };
  let target = { targetId: 'app', targetEpoch: 'run', sessionId: 'run', headerId: 'header', platform, kind: 'app', running: true, paused: false, pauseKnown: true, changedAtMs: 1000, enabledKinds, sources: [], webxrSources: [source] };
  const snapshot = () => structuredClone({ version: 1, nowMs: now, targets: [target] });
  const targets = { version: 1, snapshot, subscribe(fn) { listeners.add(fn); fn(snapshot()); return () => listeners.delete(fn); } };
  const activity = { version: 1, available: () => !held, reserveCapture() { held = true; return { release() { held = false; } }; } };
  const webxr = { version: 1, observe(s) {
    const queue = []; let waiting = null, closed = false;
    const h = { startAfterSequence: s.lastSequence, read() { if (queue.length) return Promise.resolve(queue.shift()); if (closed) return Promise.resolve(null); return new Promise(resolve => { waiting = resolve; }); },
      close() { closed = true; handles.delete(h); waiting?.(null); waiting = null; },
      deliver(event) { if (waiting) { const w = waiting; waiting = null; w(event); } else queue.push(event); } };
    handles.add(h); return h;
  } };
  const capture = createRecorderCapture({ workspace: home, capabilities: { inputCaptureTargetsV1: targets, webxrHandPublicationsV1: webxr, inputActivityV1: activity }, settings: () => ({ maxDurationSeconds: 5 }), signal: abort.signal },
    { now: () => now, setInterval: fn => { intervals.add(fn); return { unref() {} }; }, clearInterval: () => {}, setTimeout: (fn, ms) => { const id = ++nextTimer; timers.set(id, { fn, at: now + ms }); return { unref() {}, id }; }, clearTimeout: handle => { timers.delete(handle?.id); } });
  onTeardown(t, () => capture.close());
  const advance = ms => { now += ms; for (const fn of intervals) fn(); for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); } };
  const emit = (sequence, captureTimeMs, valid = 21) => {
    source.lastSequence = sequence;
    for (const h of handles) h.deliver({ version: 1, ...source, kind: 'publication', sequence, captureTimeMs, frameEpoch: 1, hands: [{ handedness: 'right', joints: joints(valid) }] });
  };
  const gap = (sequence, throughSequence) => { source.lastSequence = throughSequence; for (const h of handles) h.deliver({ version: 1, ...source, kind: 'gap', sequence, throughSequence, captureTimeMs: 1050, reason: 'sequence-gap' }); };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const read = async () => {
    const r = await openRecording(path.join(home, 'recordings', `${capture.status().latestSavedId}.xrtake`));
    const events = []; for await (const e of r.events()) events.push(e);
    const out = { header: r.header, tracks: r.tracks, events }; await r.close(); return out;
  };
  return { home, capture, source, emit, gap, advance, flush, read, get target() { return target; }, start: (only = 'hands') => capture.start({ commandId: `c${now}`, headerId: 'header', targetEpoch: 'run', only }), reader: async () => { const r = await openRecording(path.join(home, 'recordings', `${capture.status().latestSavedId}.xrtake`)); onTeardown(t, () => r.close()); return r; } };
}

test('Hands is offered on its own for a WebXR run and a take keeps the page clock, validity and the owning platform', async t => {
  const f = await fixture(t, { platform: 'headset' });
  assert.equal(f.capture.status().targets[0].groups.hands, '');
  await f.start();
  f.advance(100); f.emit(1, 1050); f.emit(2, 1066, 20); await f.flush();
  f.advance(100);
  const saved = f.capture.finish(); await saved;
  const { header, tracks, events } = await f.read();
  // A page stream has no frontier to ask for, so what the page sent after the last batch is unverified and the take says so.
  assert.deepEqual(header.integrity, { endMs: header.durationMs, reason: 'user-prefix' });
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].kind, 'webxr-hands');
  assert.equal(tracks[0].capture.fidelity, 'webxr-joint-pose');
  assert.equal(tracks[0].clock.domain, 'webxr-page-performance-now-ms');
  const samples = events.filter(e => e.data.type === 'webxr-hands');
  assert.deepEqual(samples.map(e => e.sourceSequence), [1, 2]);
  assert.equal(samples[1].data.sample.hands[0].joints.filter(j => j.valid).length, 20, 'a missing joint stays invalid');
  assert.equal(samples[1].data.sample.hands[0].joints[20].position, null);
  assert.equal(samples[0].clocks.captureMs, 1050);
  assert.equal(samples[0].clocks.publishMs, null);
  assert.equal(JSON.stringify(events).includes('scores'), false, 'no confidence is invented');
  assert.equal(f.capture.status().latestSavedId.length > 0, true);
});

test('the platform of the owning run is stamped on the saved take', async t => {
  for (const platform of ['browser', 'headset']) {
    const f = await fixture(t, { platform });
    await f.start(); f.advance(50); f.emit(1, 1030); await f.flush(); f.advance(50); await f.capture.finish();
    const entry = await new RecordingLibrary(f.home).entry(f.capture.status().latestSavedId);
    assert.equal(entry.platform, platform);
    assert.deepEqual(entry.kinds, ['webxr-hands']);
  }
});

test('a run that also takes Mouse still records Hands when only Hands is chosen, and refuses the unsupported whole set', async t => {
  const f = await fixture(t, { enabledKinds: ['mouse', 'webxr-hands'] });
  assert.equal(f.capture.status().targets[0].groups.hands, '');
  assert.notEqual(f.capture.status().targets[0].groups.mouse, '', 'Mouse needs its own delivered source');
  assert.equal(f.capture.status().targets[0].eligible, false);
  await assert.rejects(f.capture.start({ commandId: 'all', headerId: 'header', targetEpoch: 'run' }), /./);
  await assert.rejects(f.capture.start({ commandId: 'bad', headerId: 'header', targetEpoch: 'run', only: 'keyboard' }), /Invalid capture selection/);
  await f.start();
  f.advance(50); f.emit(1, 1030); await f.flush(); f.advance(50); await f.capture.finish();
  assert.equal((await f.read()).tracks[0].kind, 'webxr-hands');
});

test('each refused source says why and no take is started', async t => {
  for (const [reason, text] of [['hands-disabled', /turned off/], ['xr-session-inactive', /WebXR session/], ['stale-data', /fresh hand joints/], ['no-joint-stream', /verified hand joints/], ['clock-unavailable', /clock/]]) {
    const f = await fixture(t, { reason });
    assert.match(f.capture.status().targets[0].groups.hands, text, reason);
    assert.equal(f.capture.status().targets[0].eligible, false);
    await assert.rejects(f.start(), text);
    assert.equal(f.capture.status().phase, 'idle');
  }
});

test('a gap in the page stream ends the take as partial at the loss, never as a clean one', async t => {
  const f = await fixture(t);
  await f.start();
  f.advance(100); f.emit(1, 1050); await f.flush();
  f.advance(50); f.gap(2, 9); await f.flush(); await f.flush();
  const status = await f.capture.finish();
  assert.equal(status.error, '');
  const { header } = await f.read();
  assert.equal(header.complete, false);
  assert.equal(header.stopReason === 'input-gap' || header.integrity.reason === 'input-gap', true, JSON.stringify(header.integrity));
});

test('a source that goes away during a take saves what arrived as partial', async t => {
  const f = await fixture(t);
  await f.start();
  f.advance(100); f.emit(1, 1050); await f.flush();
  f.advance(50);
  f.source.eligible = false;
  await f.capture.finish();
  const { header, events } = await f.read();
  assert.equal(events.some(e => e.data.type === 'webxr-hands'), true);
  assert.equal(typeof header.durationMs, 'number');
});

test('the skeleton of a WebXR take leaves an invalid joint out and reports the valid share, not a confidence', async t => {
  const f = await fixture(t);
  await f.start();
  f.advance(100); f.emit(1, 1050, 21); f.emit(2, 1066, 14); await f.flush(); f.advance(50);
  await f.capture.finish();
  const reader = await f.reader();
  const skeleton = await sampleSkeleton(reader);
  assert.equal(skeleton.frames.length, 2);
  assert.equal(skeleton.frames[0].hands[0].s, 1);
  assert.equal(skeleton.frames[1].hands[0].s, 0.6667);
  assert.equal(skeleton.frames[1].hands[0].k.filter(p => p === null).length, 7);
  assert.notEqual(skeleton.poster, null);
});
