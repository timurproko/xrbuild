// Synthetic registered-policy tests; no hardware or native delivery claims.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { playbackNormalizer, playbackPolicies } from '../playback-normalize.mjs';
import { track, event, scratch } from './storage-fixtures.mjs';
import path from 'node:path';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
import { RecordingPlayback } from '../playback.mjs';
import { RecordingLibrary } from '../library.mjs';
const apiFile = process.env.XRB_PLUGIN_API;
const h = () => ({ ...track(), capture: { stage: 'provider-publication', fidelity: 'provider-published' } });
const m = () => ({ ...track('mouse'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, bounds: { eventBytes: 8192, stateItems: 256, textBytes: 0 } });
const target = { inputFrontiers: 1, kindResults: 1, stateRecords: 1, supported: [
  { kind: 'hands', schema: 'provider-hands-v1', mode: 'raw', enabled: true, available: true },
  { kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true },
] };
test('all representable supported kinds adopt together with per-track reconstruction policies and timing projection', { skip: !apiFile }, async () => {
  const api = await import(pathToFileURL(apiFile).href), hands = h(), mouse = m();
  const bridge = playbackNormalizer(api, { tracks: [hands, mouse, track('keyboard')] }, target);
  assert.deepEqual(bridge.admitted, ['hands','mouse']); assert.deepEqual(bridge.unsupported, ['keyboard']);
  assert.deepEqual(bridge.frontiers({ hands: 16, mouse: 2 }), { hands: 16, mouse: 2 });
  assert.equal(bridge.plans.get('hands').windowMs, 1000); assert.equal(bridge.plans.get('mouse').windowMs, null);
  assert.equal(bridge.plans.get('mouse').checkpoint, 'strict-before');
  assert.equal(bridge.event(event(hands)).data.type, 'hands'); assert.equal(bridge.event(event(mouse)).data.type, 'pointer');
  assert.throws(() => bridge.frontiers({ keyboard: 4 }), /Unadmitted/);
  for (const kind of ['mouse','hands']) for (const flag of ['enabled','available']) {
    assert.throws(() => playbackNormalizer(api, { tracks: [hands, mouse] }, { ...target, supported: target.supported.map(s => s.kind === kind ? { ...s, [flag]: false } : s) }), /mode is unavailable/);
  }
  assert.throws(() => playbackNormalizer(api, { tracks: [hands, { ...mouse, schema: { id: 'app-mouse-v1', version: 2 } }] }, target), /no lossless/);
});
test('writer-created mixed history uses each registered window, one ordered pump and actual per-kind successor metadata', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), hands = h(), mouse = m();
  const writer = await createCaptureWriter(home, { tracks: [hands, mouse], maxDurationSeconds: 300 });
  const records = [event(hands, 0, 1, 1), event(mouse, 10, 1, 2), event(hands, 1000, 2, 3),
    event(mouse, 100000, 2, 4, { type: 'checkpoint', state: { known: false } }),
    event(hands, 179000, 3, 5), event(mouse, 179500, 3, 6), event(hands, 179500, 4, 7), event(hands, 180000, 5, 8), event(mouse, 190000, 4, 9)];
  for (const [i, record] of records.entries()) { const { clipSequence, ...candidate } = record; if (candidate.data.type === 'checkpoint') candidate.origin = 'boundary'; assert.ok(writer.enqueue(candidate, i + 1)); }
  await writer.finish(200000);
  let state, player; const sends = [], controls = [];
  const library = new RecordingLibrary(home, { active: () => player?.activeId ?? null });
  const capability = {
    async adopt(request) { state = { ...request, leaseId: 'mixed', timelineEpoch: 1, revision: 1, phase: 'reconstructing', paused: true, consumedSequence: 0, commandId: 0 }; return state; },
    state() { return state; },
    async send(request) { sends.push(request); state = { ...state, revision: state.revision + 1, consumedSequence: request.deliverySequence }; return state; },
    async control(request) { controls.push(request); state = { ...state, revision: state.revision + 1, commandId: request.commandId,
      ...(request.positionMs !== undefined ? { positionMs: request.positionMs, timelineEpoch: state.timelineEpoch + 1, consumedSequence: 0 } : {}), phase: request.action === 'release' ? 'realtime' : 'paused' }; return state; },
  };
  player = new RecordingPlayback({ api, library, capability, currentTarget: () => target, openRecording });
  t.after(() => player.close());
  const entry = (await library.list())[0]; await player.dispatch('select', entry); await player.dispatch('play', entry); await player.pump;
  assert.deepEqual(sends.map(r => r.event.clipSequence), [1,2,3,4,5,6,7,8,9]);
  assert.deepEqual(sends[0].nextInputOffsets, { mouse: 10, hands: 1000 });
  assert.deepEqual(sends[5].nextInputOffsets, { hands: 179500, mouse: 190000 });
  assert.deepEqual(sends.at(-1).nextInputOffsets, {});
  assert.equal(player.state().metrics.maxPending, 1); assert.equal(player.state().metrics.maxLookahead, 1);
  sends.length = 0;
  await player.dispatch('seek', { ...entry, positionMs: 180000 }); await player.pump;
  const history = sends.filter(r => r.phase === 'reconstruct');
  assert.deepEqual(history.map(r => r.event.clipSequence), [4,5,6,7], 'mouse starts at its checkpoint, hands only in its own one-second prefix');
  assert.ok(history.every(r => r.nextInputOffsets === undefined));
  const seek = controls.find(r => r.action === 'seek'); assert.equal(seek.firstOffsetMs, 180000); assert.deepEqual(seek.firstInputOffsets, { hands: 180000, mouse: 190000 });
  assert.equal(player.state().paused, true); assert.equal(player.state().positionMs, 180000);
  assert.ok(sends.filter(r => r.phase === 'play').every(r => r.event.offsetMs >= 180000));
});
test('a future kind registers normalization and history without changing orchestration or enabling deferred keyboard', { skip: !apiFile }, async () => {
  const api = await import(pathToFileURL(apiFile).href);
  class Codecs extends api.RecordedInputCodecs {
    constructor() { super(); this.register({ kind: 'fixture-kind', schema: 'fixture-v1', maxBytes: 8192, validate: d => d.type === 'fixture' && d.value === 7 }); }
  }
  const policy = { kind: 'fixture-kind', schema: 'fixture-v1', version: 1, mode: 'default', budget: 'mouse', maxTracks: 1, trackLimit: 'fixture limit',
    prepare() {}, units: t => t.units, normalize: data => ({ type: 'fixture', value: data.value }),
    history: { checkpoint: 'strict-before', windowMs: null, maxRecords: 3, counts: () => true, error: 'fixture history' } };
  const fixture = { ...m(), trackId: 'future', kind: 'fixture-kind', schema: { id: 'fixture-v1', version: 1 } };
  const reader = { tracks: [h(), fixture, track('keyboard')] };
  const tgt = { ...target, supported: [...target.supported, { kind: 'fixture-kind', schema: 'fixture-v1', mode: 'default', enabled: true, available: true }] };
  const bridge = playbackNormalizer({ ...api, RecordedInputCodecs: Codecs }, reader, tgt, [...playbackPolicies, policy]);
  assert.deepEqual(bridge.admitted, ['hands','future']); assert.deepEqual(bridge.unsupported, ['keyboard']);
  assert.equal(bridge.plans.get('future'), policy.history);
  const normalized = bridge.event({ ...event(h()), trackId: 'future', data: { value: 7 } });
  assert.deepEqual(normalized.data, { type: 'fixture', value: 7 });
  assert.deepEqual(bridge.frontiers({ hands: 16, future: 4 }), { hands: 16, 'fixture-kind': 4 });
});
