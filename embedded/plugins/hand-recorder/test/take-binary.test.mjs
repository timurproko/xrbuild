import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { recoverCapture } from '../capture-recovery.mjs';
import { openRecording } from '../input-reader.mjs';
import { RecordingLibrary } from '../library.mjs';
import { SCHEMAS } from '../input-format.mjs';
import { MAGIC } from '../take-codec.mjs';
import { track, event, scratch } from './storage-fixtures.mjs';

const candidate = e => { const { clipSequence, ...rest } = e; return rest; };
const all = async reader => { const out = []; for await (const e of reader.events()) out.push(e); return out; };
const f32 = value => Array.isArray(value) ? value.map(f32) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ['captureTimeMs', 'publishTimeMs', 'hostTimeMs', 'offsetMs', 'trackingHz', 'arrivalMs', 'captureMs', 'publishMs', 'uncertaintyMs', 'sourceOriginMs'].includes(k) ? v : f32(v)])) : typeof value === 'number' && !Number.isInteger(value) ? Math.fround(value) : value;
const point = (hand, joint, frame) => [0.1 * hand + 0.01 * joint + 0.05 * Math.sin(frame / 20 + joint) + Math.random() * 0.0005, 0.02 * joint + 0.03 * Math.cos(frame / 25) + Math.random() * 0.0005, -0.3 + 0.01 * joint + Math.random() * 0.0005];
const webxrTrack = () => ({ ...track('hands'), trackId: 'webxr-hands', kind: 'webxr-hands', schema: { id: SCHEMAS['webxr-hands'], version: 1 }, bounds: { eventBytes: 65536, stateItems: 255, textBytes: 0 } });
const webxrEvent = (t, frame, hz, { radius = true } = {}) => {
  const offsetMs = frame * 1000 / hz, joints = hand => Array.from({ length: 21 }, (_, j) => ({ valid: !(hand === 1 && frame % 50 === 3 && j === 4), position: null, ...(radius ? { radius: 0.008 + j * 0.0001 } : {}), ...(j === 2 ? { emulated: frame % 2 === 0 } : {}) }));
  const hands = [0, 1].map(hand => ({ handedness: hand ? 'right' : 'left', joints: joints(hand).map((joint, j) => joint.valid ? { ...joint, position: point(hand, j, frame) } : joint) }));
  return { trackId: t.trackId, trackSequence: frame + 1, offsetMs, sourceSequence: frame + 1, clocks: { captureMs: 1000 + offsetMs, publishMs: null, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'webxr-hands', sample: { sequence: frame + 1, captureTimeMs: 1000 + offsetMs, frameEpoch: 1, hands } } };
};
const nativeEvent = (t, frame, hz, handCount) => {
  const offsetMs = frame * 1000 / hz;
  const hands = Array.from({ length: handCount }, (_, hand) => ({ id: hand + 7, handedness: hand ? 1 : -1, grabbing: frame % 9 === 0, pinch: [frame % 2 === 0, false, true, false], keypoints: Array.from({ length: 21 }, (_, j) => point(hand, j, frame)), scores: Array.from({ length: 21 }, (_, j) => 0.5 + j / 100), pinchPositions: Array.from({ length: 4 }, (_, j) => point(hand, j, frame)), grabPosition: point(hand, 1, frame), palm: Array.from({ length: 4 }, (_, j) => point(hand, j, frame)) }));
  return { trackId: t.trackId, trackSequence: frame + 1, offsetMs, sourceSequence: frame + 1, clocks: { captureMs: 1000 + offsetMs, publishMs: 1002 + offsetMs, arrivalMs: 1003 + offsetMs }, uncertaintyMs: null, origin: 'physical', data: { type: 'publication', sample: { sequence: frame + 1, captureTimeMs: 1000 + offsetMs, publishTimeMs: 1002 + offsetMs, frame: { type: 2, version: 2, seq: frame + 1, captureTimeMs: 1000 + offsetMs, hostTimeMs: 1002 + offsetMs, trackingHz: hz, capabilities: { pinch: true, grab: true, palm: true }, hands } } } };
};
async function record(t, tracks, produce, seconds) {
  const home = await scratch(t), writer = await createCaptureWriter(home, { tracks, maxDurationSeconds: 120 }), sent = [];
  let ordinal = 0;
  for (const e of produce()) { assert.ok(writer.enqueue(candidate(e), ++ordinal), JSON.stringify(writer.status.terminal)); sent.push(e); if (ordinal % 40 === 0) await writer.advanceWatermark(e.offsetMs); }
  const saved = await writer.finish(seconds * 1000 - 1);
  return { home, writer, saved, sent, file: new RecordingLibrary(home).paths(saved.id).raw };
}

test('a take is saved as a binary file whose every value reads back as capture float32, with side records in order', async t => {
  const x = webxrTrack(), m = track('mouse');
  const { saved, file, sent: events } = await record(t, [x, m], function* () {
    let clicks = 0; for (let frame = 0; frame < 150; frame++) { yield webxrEvent(x, frame, 72, { radius: frame < 100 }); if (frame % 30 === 7) yield event(m, frame * 1000 / 72 + 1, ++clicks, clicks); }
  }, 3);
  assert.match(file, /\.xrtake$/); assert.deepEqual((await fs.readFile(file)).subarray(0, 8), MAGIC);
  assert.deepEqual((await fs.readdir(path.dirname(file))).filter(n => n.startsWith('.partial')), []);
  const reader = await openRecording(file), read = await all(reader);
  assert.equal(reader.header.complete, true); assert.equal(reader.header.durationMs, 2999); assert.equal(read.length, events.length);
  events.forEach((e, i) => { const { clipSequence, ...got } = read[i], { clipSequence: sentClip, ...want } = f32(e); void sentClip; assert.deepEqual(got, want); assert.equal(clipSequence, i + 1); });
  assert.ok(Object.is(read.find(e => e.trackId === 'mouse').data.x, -0));
  assert.equal(saved.duration, 2.999); assert.ok(reader.stats.indexEntries >= 3); await reader.close();
});

test('native hand frames keep handedness, pinch, grab, palm and scores as float32 and the range seek finds the right chunk', async t => {
  const h = { ...track('hands'), bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 } };
  const { file, sent } = await record(t, [h], function* () { for (let frame = 0; frame < 300; frame++) yield nativeEvent(h, frame, 60, frame % 7 === 0 ? 0 : 2); }, 5);
  const reader = await openRecording(file), slice = [];
  for await (const e of reader.events({ fromMs: 2000, toMs: 3000 })) slice.push(e);
  const expected = sent.filter(e => e.offsetMs >= 2000 && e.offsetMs < 3000);
  assert.equal(slice.length, expected.length); assert.ok(slice.length > 50);
  slice.forEach((e, i) => { const { clipSequence, ...got } = e, { clipSequence: sentClip, ...want } = f32(expected[i]); void sentClip; assert.deepEqual(got, want); });
  assert.ok(Object.isFrozen(slice[0].data.sample.frame.hands)); await reader.close();
});

test('a 60 s two-hand Headset take is at most 3 MB and a 60 s Desktop take at most 1.5 MB, and the first open is fast', async t => {
  const x = webxrTrack(), h = { ...track('hands'), bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 } };
  const headset = await record(t, [x], function* () { for (let frame = 0; frame < 60 * 72; frame++) yield webxrEvent(x, frame, 72); }, 60);
  const desktop = await record(t, [h], function* () { for (let frame = 0; frame < 60 * 30; frame++) yield nativeEvent(h, frame, 30, 1); }, 60);
  const sizes = [(await fs.stat(headset.file)).size, (await fs.stat(desktop.file)).size];
  assert.ok(sizes[0] <= 3 * 1024 * 1024, `headset ${sizes[0]}`); assert.ok(sizes[1] <= 1.5 * 1024 * 1024, `desktop ${sizes[1]}`);
  const started = performance.now(), reader = await openRecording(headset.file, { observe: () => () => {} }), opened = performance.now() - started;
  assert.equal(reader.stats.events, 60 * 72); assert.ok(opened < 500, `open took ${opened} ms`); await reader.close();
  console.log(JSON.stringify({ fixture: 'synthetic-binary-take', headsetBytes: sizes[0], desktopBytes: sizes[1], openMs: Math.round(opened) }));
});

test('a take killed while recording opens with every complete chunk, without a partial copy, and recovery publishes it once', async t => {
  const home = await scratch(t), child = spawn(process.execPath, [fileURLToPath(new URL('./take-crash.fixture.mjs', import.meta.url)), home], { stdio: ['ignore', 'pipe', 'pipe'] });
  let error = ''; child.stderr.on('data', b => error += b); assert.equal(await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); }), 0, error);
  const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id);
  assert.deepEqual(await new RecordingLibrary(home).list(), []);
  // A torn next chunk, as a kill in the middle of a write leaves it.
  await fs.appendFile(files.take, Buffer.concat([Buffer.from('CHNK'), Buffer.from([255, 255, 0, 0, 9, 9])]));
  const reader = await openRecording(files.take), events = await all(reader);
  assert.equal(reader.header.complete, false); assert.equal(reader.header.stopReason, 'interrupted');
  assert.equal(events.length, 180); assert.ok(events.every(e => e.offsetMs < 3000)); assert.equal(events.at(-1).clipSequence, 180); await reader.close();
  assert.deepEqual((await fs.readdir(path.dirname(files.take))).filter(n => n.includes('partial')), []);
  const entry = await recoverCapture(home, id); assert.equal(entry.id, id); assert.equal((await new RecordingLibrary(home).list()).length, 1);
  assert.equal((await recoverCapture(home, id)).revision, entry.revision);
});

test('recovery refuses a take whose writer is still alive, and an abandoned take with no complete chunk leaves nothing', async t => {
  const home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [webxrTrack()] });
  await assert.rejects(recoverCapture(home, writer.id), /alive/); await writer.abandon();
  assert.equal(await fs.lstat(writer.file).then(() => true, () => false), false);
});

test('a damaged sealed take and a tampered chunk are refused rather than trimmed', async t => {
  const x = webxrTrack(), { file } = await record(t, [x], function* () { for (let frame = 0; frame < 140; frame++) yield webxrEvent(x, frame, 60); }, 3);
  const bytes = await fs.readFile(file), bad = Buffer.from(bytes); bad[400] ^= 0xff;
  const damaged = path.join(path.dirname(file), 'damaged.xrtake'); await fs.writeFile(damaged, bad);
  await assert.rejects(openRecording(damaged), /cut short|checksum|match|Malformed|inflate/);
  const trailing = path.join(path.dirname(file), 'trailing.xrtake'); await fs.writeFile(trailing, Buffer.concat([bytes, Buffer.from('x')]));
  await assert.rejects(openRecording(trailing), /Trailing/);
});

test('a take stopped before the second it was in drops the events past its end from chunks already written', async t => {
  const x = webxrTrack(), home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] });
  let ordinal = 0; for (let frame = 0; frame < 150; frame++) writer.enqueue(candidate(webxrEvent(x, frame, 60)), ++ordinal);
  await writer.advanceWatermark(2400); writer.sealPartial('late-test', 1500);
  const saved = await writer.finish(2400), reader = await openRecording(new RecordingLibrary(home).paths(saved.id).raw), events = await all(reader);
  assert.equal(saved.duration, 1.5); assert.equal(reader.header.complete, false); assert.ok(events.length > 0 && events.every(e => e.offsetMs < 1500)); assert.equal(events.length, 90); await reader.close();
});
