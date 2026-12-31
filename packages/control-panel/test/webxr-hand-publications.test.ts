// Intent: Record Hands on supported Browser and Headset WebXR runs. A page's reported joints become a source only while
// its run is live, are eligible only when fresh, clocked and verified, and reach a reader with their gaps and an honest end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebXrHandBroker, type WebXrEvent } from '../src/webxr-hand-publications.ts';

const STREAM = '11111111-2222-3333-4444-555555555555';
const SCOPE = { targetId: 'demo', sessionId: 'run-1', platform: 'headset' as const };
const joints = (valid = 21) => Array.from({ length: 21 }, (_, i) => i < valid ? { valid: true, position: [i / 100, 1.3, -0.3] as [number, number, number], radius: 0.008 } : { valid: false, position: null });
const sample = (sequence: number, captureTimeMs: number, valid = 21) => ({ sequence, captureTimeMs, frameEpoch: 1, hands: [{ handedness: 'right', joints: joints(valid) }] });

function fixture(live = true) {
  let now = 10_000, alive = live;
  const broker = new WebXrHandBroker(() => now, () => alive);
  // Page time runs 3000 ms behind the panel, measured over a 4 ms round trip.
  const body = (over: Record<string, unknown> = {}) => ({ version: 1, stream: STREAM, handsEnabled: true, sessionActive: true,
    latest: { sequence: 1, captureTimeMs: now - 3000 - 10, hands: 1, complete: 1 }, verifiedMs: now - 3000 - 10,
    clock: { sentMs: now - 3000 - 2, receivedMs: now - 3000 + 2, panelMs: now }, items: [], ...over });
  return { broker, body, report: (over: Record<string, unknown> = {}) => broker.report(SCOPE, body(over)), set: (ms: number) => { now = ms; }, advance: (ms: number) => { now += ms; }, kill: () => { alive = false; } };
}
const source = (f: ReturnType<typeof fixture>) => f.broker.sources().sources[0];

test('a fresh, clocked, verified page report makes an eligible source stamped with its platform and the page clock', () => {
  const f = fixture();
  try {
    assert.equal(f.report().record, false);
    const s = source(f);
    assert.equal(s.eligible, true);
    assert.equal(s.platform, 'headset');
    assert.equal(s.kind, 'app');
    assert.deepEqual(s.clockMapping, { offsetMs: 3000, uncertaintyMs: 3 });
    assert.equal(s.captureAgeMs, 10);
  } finally { f.broker.close(); }
});

test('each missing precondition refuses with its own reason', () => {
  const f = fixture();
  try {
    f.report({ handsEnabled: false }); assert.equal(source(f).reason, 'hands-disabled');
    f.report({ sessionActive: false }); assert.equal(source(f).reason, 'xr-session-inactive');
    f.report({ verifiedMs: null }); assert.equal(source(f).reason, 'no-joint-stream');
    f.report({ clock: undefined }); assert.equal(source(f).eligible, true, 'the earlier clock estimate is kept');
    f.advance(1600); f.broker.expire(); assert.equal(source(f).reason, 'stale-data', 'no report for 1.6 s');
    f.report(); assert.equal(source(f).eligible, true, 'a fresh report recovers it');
    f.kill(); f.broker.expire(); assert.equal(f.broker.sources().sources.length, 0, 'a source ends with its run');
  } finally { f.broker.close(); }
});

test('a clock round trip over the bound is not accepted as a clock', () => {
  const f = fixture();
  try {
    f.report({ clock: { sentMs: 6000, receivedMs: 6300, panelMs: 10_000 } });
    assert.equal(source(f).clockMapping?.uncertaintyMs, 151);
    assert.equal(source(f).reason, 'clock-unavailable');
  } finally { f.broker.close(); }
});

test('an open observation asks the page to send, receives samples in order and names a jump in numbering as a gap', async () => {
  const f = fixture();
  try {
    f.report();
    const s = source(f), handle = f.broker.observe(s);
    assert.equal(handle.startAfterSequence, 0);
    assert.equal(f.report().record, true, 'the answer to the next report asks for samples');
    f.report({ items: [sample(5, 7000), sample(6, 7016), sample(9, 7048, 20)] });
    const events: WebXrEvent[] = [];
    for (let i = 0; i < 4; i++) events.push((await handle.read())!);
    assert.deepEqual(events.map(e => e.kind), ['publication', 'publication', 'gap', 'publication']);
    const gap = events[2];
    assert.ok(gap.kind === 'gap' && gap.sequence === 7 && gap.throughSequence === 8 && gap.reason === 'sequence-gap' && gap.captureTimeMs === 7016, 'the loss is placed at the last sample before it');
    const last = events[3];
    assert.ok(last.kind === 'publication' && last.hands[0].joints.filter(j => j.valid).length === 20, 'joint validity is kept as reported');
    assert.equal(last.kind === 'publication' && 'scores' in last.hands[0], false);
    handle.close();
    assert.equal(f.report().record, false, 'a closed observation stops the request for samples');
  } finally { f.broker.close(); }
});

test('an explicit page gap is delivered, and replayed or out-of-order samples are ignored', async () => {
  const f = fixture();
  try {
    f.report();
    const handle = f.broker.observe(source(f));
    f.report({ items: [sample(1, 7000), { gap: { sequence: 2, throughSequence: 40, reason: 'page-upload-overflow' } }, sample(41, 8000), sample(41, 8000), sample(3, 7100)] });
    const kinds: string[] = [];
    for (let i = 0; i < 3; i++) kinds.push((await handle.read())!.kind);
    assert.deepEqual(kinds, ['publication', 'gap', 'publication']);
    const next = handle.read(); handle.close(); assert.equal(await next, null, 'nothing further was admitted');
  } finally { f.broker.close(); }
});

test('hands turned off, the session ending or a silent page ends the observation as an incomplete terminal', async () => {
  for (const [name, act, reason] of [
    ['disabled', (f: ReturnType<typeof fixture>) => f.report({ handsEnabled: false }), 'hands-disabled'],
    ['session end', (f: ReturnType<typeof fixture>) => f.report({ sessionActive: false }), 'xr-session-ended'],
    ['silent', (f: ReturnType<typeof fixture>) => { f.advance(3100); f.broker.expire(); }, 'source-stale'],
    ['run end', (f: ReturnType<typeof fixture>) => { f.kill(); f.broker.expire(); }, 'target-ended'],
  ] as const) {
    const f = fixture();
    try {
      f.report();
      const handle = f.broker.observe(source(f));
      f.report({ items: [sample(1, 7000)] });
      act(f);
      assert.equal((await handle.read())!.kind, 'publication', name);
      const end = (await handle.read())!;
      assert.ok(end.kind === 'terminal' && end.reason === reason && end.drainComplete === false && end.lastAcceptedSequence === 1, `${name}: ${JSON.stringify(end)}`);
    } finally { f.broker.close(); }
  }
});

test('reports are bounded and checked: bad shapes, joint counts and unknown fields are refused', () => {
  const f = fixture();
  try {
    assert.throws(() => f.report({ items: [{ ...sample(1, 1), hands: [{ handedness: 'right', joints: joints().slice(0, 20) }] }] }), /Invalid WebXR hand report/);
    assert.throws(() => f.report({ items: [{ ...sample(1, 1), confidence: 1 }] }), /Invalid/);
    assert.throws(() => f.report({ items: [{ ...sample(1, 1), hands: [{ handedness: 'right', joints: [{ valid: true, position: null }, ...joints().slice(1)] }] }] }), /Invalid/);
    assert.throws(() => f.report({ items: Array.from({ length: 65 }, (_, i) => sample(i + 1, 1)) }), /Invalid/);
    assert.throws(() => f.report({ stream: 'not-a-uuid' }), /Invalid/);
  } finally { f.broker.close(); }
});

test('a new page stream replaces the old source and ends a reader of it', async () => {
  const f = fixture();
  try {
    f.report();
    const handle = f.broker.observe(source(f));
    f.broker.report(SCOPE, { ...f.body(), stream: '99999999-2222-3333-4444-555555555555' });
    const end = (await handle.read())!;
    assert.ok(end.kind === 'terminal' && end.reason === 'source-retired');
    assert.equal(f.broker.sources().sources[0].observationEpoch, '99999999-2222-3333-4444-555555555555');
  } finally { f.broker.close(); }
});
