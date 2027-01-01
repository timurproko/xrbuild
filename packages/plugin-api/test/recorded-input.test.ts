import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECORDED_INPUT_CODECS, RECORDED_INPUT_VERSION, RecordedInputCodecs, recordedInputCopy, recordedInputTrack } from '../recorded-input.ts';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from '../testing.ts';

const codecs = new RecordedInputCodecs();
const fixture = recordedInputConformanceV1;
const order = fixture.cases.find(c => c.id === 'global-equal-time-order')!;
const events = order.steps.map(s => s.payload as any);
test('three typed replay schemas, no file reader or hand-shaped generic alias', () => {
  assert.equal(RECORDED_INPUT_VERSION, 1);
  assert.deepEqual(Object.keys(RECORDED_INPUT_CODECS), ['hands','mouse','keyboard']);
  for (const event of events) {
    const track = recordedInputTrack(fixture.tracks.find(t => t.trackId === event.trackId));
    const copy = codecs.event(event, track);
    assert.notEqual(copy, event); assert.deepEqual(copy, event); assert.ok(Object.isFrozen(copy.data));
  }
  assert.throws(() => codecs.event(events[2], fixture.tracks[0]));
  assert.throws(() => codecs.event({ ...events[1], data: events[2].data }, fixture.tracks[1]));
});
test('optional source/track provenance and segmented clocks retain bounded immutable evidence', () => {
  const base = fixture.tracks[2], mapping = { segment: 0, sourceOriginMs: 1000, offsetOriginMs: -0, scale: 1 as const, uncertaintyMs: null };
  const track = recordedInputTrack({ ...base, fidelity: 'provider-published', initialState: { known: false }, source: { ...base.source, trackEpoch: 'track', sessionId: 'session', providerVersion: null }, clock: { ...base.clock, mappingOffsetMs: null, mappings: [mapping] } });
  assert.equal(track.source.trackEpoch, 'track'); assert.equal(track.source.providerVersion, null); assert.ok(Object.is(track.clock.mappings![0].offsetOriginMs, -0)); assert.ok(Object.isFrozen(track.clock.mappings));
  assert.throws(() => recordedInputTrack({ ...track, source: { ...track.source, authority: 'extra' } }));
  assert.throws(() => recordedInputTrack({ ...track, clock: { ...track.clock, mappings: [{ ...mapping, scale: 2 }] } }));
  assert.throws(() => recordedInputTrack({ ...track, clock: { ...track.clock, mappings: [mapping, mapping] } }));
});
test('ordered state-only records require negotiation and strict bounded data', () => {
  const track = recordedInputTrack({ ...fixture.tracks[2], stateRecords: 1 });
  for (const data of [{ type: 'state', action: 'checkpoint', state: { known: false } }, { type: 'state', action: 'focus', focused: false }, { type: 'state', action: 'cancel', reason: 'source-boundary' }, { type: 'state', action: 'clock-segment', mapping: { segment: 1, sourceOriginMs: 1, offsetOriginMs: 0, scale: 1, uncertaintyMs: null } }]) {
    const event = { ...events[2], origin: 'boundary', data }; assert.deepEqual(codecs.event(event, track), event);
    assert.throws(() => codecs.event(event, fixture.tracks[2]));
  }
  for (const data of [{ type: 'state', action: 'checkpoint', state: { known: false, held: [] } }, { type: 'state', action: 'focus', focused: 1 }, { type: 'state', action: 'cancel', reason: 'x'.repeat(161) }, { type: 'state', action: 'clock-segment', mapping: { segment: 0, sourceOriginMs: 0, offsetOriginMs: 0, scale: 2, uncertaintyMs: 0 } }]) assert.throws(() => codecs.event({ ...events[2], data }, track));
});
test('track identity, clocks and unknown fields are checked', () => {
  const t = fixture.tracks[0];
  for (const change of [{ trackId: '' }, { source: { owner: 'fixture', id: 'm', epoch: '' } }, { clock: { domain: 'clock', mappingOffsetMs: Infinity, uncertaintyMs: 0 } }, { clock: { domain: 'clock', mappingOffsetMs: 0, uncertaintyMs: -1 } }, { path: '/not-a-replay-input' }]) assert.throws(() => recordedInputTrack({ ...t, ...change }));
});
test('malformed clocks, layout, data, event fields and independent codec bounds', () => {
  const e = events[1], t = fixture.tracks[1];
  for (const change of [{ trackSequence: 0 }, { clipSequence: 1.5 }, { offsetMs: -1 }, { originalCaptureMs: 10, originalPublishMs: 9 }, { uncertaintyMs: -1 }, { secret: 'no unknown payload' }, { data: { ...e.data, location: 9 } }, { data: { ...e.data, modifiers: {} } }, { data: { ...e.data, code: 'x'.repeat(70000) } }]) assert.throws(() => codecs.event({ ...e, ...change }, t));
  assert.throws(() => codecs.event({ ...events[0], data: { ...events[0].data, mode: 'relative' } }, fixture.tracks[0]));
  assert.throws(() => codecs.event({ ...events[0], data: { ...events[0].data, x: 1000001 } }, fixture.tracks[0]));
});
test('absolute captured pointer motion outside the surface is retained, never clamped', () => {
  const e = codecs.event({ ...events[0], data: { ...events[0].data, x: -1, y: 2 } }, fixture.tracks[0]);
  assert.equal((e.data as any).x, -1); assert.equal((e.data as any).y, 2);
});
test('hand codec retains 255 hands, native fields and signed zero without granting a consumer', () => {
  const e = structuredClone(events[2]), t = fixture.tracks[2];
  const hand = (id: number) => ({ id, handedness: 1, grabbing: false, pinch: [true,false,false,false], keypoints: Array.from({ length: 21 }, () => [-0,.1,.2]), scores: Array(21).fill(.7), pinchPositions: Array.from({ length: 4 }, () => [.1,.2,.3]), grabPosition: [.1,.2,.3], palm: Array.from({ length: 4 }, () => [.1,.2,.3]) });
  e.data.frame.hands = Array.from({ length: 255 }, (_, i) => hand(i));
  const accepted = codecs.event(e, t) as any;
  assert.equal(accepted.data.frame.hands.length, 255); assert.ok(Object.is(accepted.data.frame.hands[0].keypoints[0][0], -0));
  e.data.frame.hands[0].scores[0] = 100;
  assert.equal(accepted.data.frame.hands[0].scores[0], .7); assert.throws(() => codecs.event(e, t));
});
test('bounded immutable JSON refuses accessors, cycles, prototypes and sparse arrays', () => {
  let evaluated = false;
  assert.throws(() => recordedInputCopy({ get value() { evaluated = true; return 1; } })); assert.equal(evaluated, false);
  const cyclic: any = {}; cyclic.self = cyclic;
  for (const value of [cyclic, new Date(), new Uint8Array(2), [undefined], Array(2), { nan: NaN }]) assert.throws(() => recordedInputCopy(value));
  const original = { nested: [1,2] }; const copy = recordedInputCopy(original); original.nested[0] = 9;
  assert.equal(copy.nested[0], 1); assert.throws(() => copy.nested.push(3));
});
test('the byte bound of a copied value is the exact size of its JSON, also for escaped keys and strings', () => {
  const inherited = Object.create({ extra: { deep: 1 } }); inherited.own = 1;
  const values: unknown[] = [{ '\u0001': '\u0001', '\u0002': '\u0002' }, ['\u0001'.repeat(5), '\u2028', '\u6587\u5b57'], { a: [1.5e-300, -0.000001, 123456789012345680000], b: [true, false, null], c: { d: {} } }, [], {}, 'x', -1.2345678901234567e-7];
  for (const value of values) {
    const exact = Buffer.byteLength(JSON.stringify(value));
    assert.deepEqual(recordedInputCopy(value, exact), value); assert.throws(() => recordedInputCopy(value, exact - 1), /input-bound/);
  }
  assert.throws(() => recordedInputCopy(inherited));
});
test('independent future kind registration is bounded and does not advertise target support', () => {
  const c = new RecordedInputCodecs();
  c.register({ kind: 'fixture-controller', schema: 'axis-v1', maxBytes: 1024, validate: d => !!d && (d as any).axis === 0 });
  assert.throws(() => c.register({ kind: 'mouse', ...RECORDED_INPUT_CODECS.mouse, validate: () => true }));
  assert.throws(() => c.register({ kind: 'x', schema: 'x', maxBytes: Infinity, validate: () => true }));
  assert.equal(c.get('fixture-controller','axis-v1')?.maxBytes, 1024);
});
test('shared conformance data has common/digital and retained hand-contact oracle subsets', () => {
  assert.equal(fixture.version, 1); assert.ok(Object.isFrozen(fixture.cases[0].steps));
  assert.deepEqual([...new Set(fixture.cases.map(c => c.subset))].sort(), ['common','hands','keyboard','mouse']);
  assert.equal(fixture.cases.filter(c => c.id.startsWith('contact-rearm-after-discontinuity/')).length, 3);
});
test('test-only clock and consumer driving are distinct and oracle mismatches fail', async () => {
  let drives = 0, deliveries: string[] = [];
  const harness = createRecordedInputConformanceHarness({ dispatch(_op, p) { const e = p as any; deliveries.push(`${e.trackId}:${e.clipSequence}`); }, drive() { drives++; }, snapshot() { return { delivered: deliveries }; } });
  harness.advanceWall(60000); assert.equal(drives, 0); assert.deepEqual(deliveries, []);
  await harness.run(order); assert.equal(drives, 3);
  await assert.rejects(harness.run(order), /Conformance mismatch/);
  assert.throws(() => harness.advanceWall(-1));
});

// Intent: XR2-1127 extras, Play's preflight judges a verified parsed event with the codec's own checks and copies nothing it discards.
test('check() refuses what event() refuses and accepts what it accepts, without building a copy', () => {
  const e = events[1], t = recordedInputTrack(fixture.tracks[1]);
  const changes: any[] = [{}, { trackSequence: 0 }, { clipSequence: 1.5 }, { offsetMs: -1 }, { originalCaptureMs: 10, originalPublishMs: 9 }, { secret: 1 }, { data: { ...e.data, location: 9 } }, { data: { ...e.data, code: 'x'.repeat(70000) } }, { data: { ...e.data, key: 'k'.repeat(70000) } }, { data: { ...e.data, x: NaN } }, { data: { ...e.data, nest: JSON.parse('{"__proto__":1}') } }];
  for (const change of changes) {
    const value = { ...e, ...change }; let byEvent = true, byCheck = true;
    try { codecs.event(value, t); } catch { byEvent = false; }
    try { assert.equal(codecs.check(value, t), undefined); } catch { byCheck = false; }
    assert.equal(byCheck, byEvent, JSON.stringify(change).slice(0, 80));
  }
  assert.ok(Object.isFrozen(codecs.event(e, t).data), 'event() still returns its frozen copy, which check() never builds');
  let deep: any = { a: 1 }; for (let i = 0; i < 40; i++) deep = { a: deep };
  assert.throws(() => codecs.check({ ...e, data: deep }, t), 'the depth bound holds for a value nobody copies');
});

test('check() counts an array the way the owned copy does, so both refuse a value over the byte bound of its codec', () => {
  const own = new RecordedInputCodecs(); own.register({ kind: 'probe', schema: 'probe-v1', maxBytes: 24 * 1024, validate: () => true });
  const t = recordedInputTrack({ ...fixture.tracks[0], kind: 'probe', schema: 'probe-v1' }), e = events[0];
  const zeros = (n: number) => ({ ...e, data: { type: 'probe', list: Array(n).fill(0) } });
  assert.doesNotThrow(() => own.event(zeros(500), t)); assert.doesNotThrow(() => own.check(zeros(500), t));
  assert.throws(() => own.event(zeros(10000), t), /bound/); assert.throws(() => own.check(zeros(10000), t), /bound/);
  // Each control character escapes to six bytes: few characters, more bytes than the bound.
  const escaped = { ...e, data: { type: 'probe', text: '\u0001'.repeat(5000) } };
  assert.throws(() => own.event(escaped, t), /bound/); assert.throws(() => own.check(escaped, t), /bound/);
});
