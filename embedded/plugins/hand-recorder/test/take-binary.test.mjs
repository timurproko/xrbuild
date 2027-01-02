import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { recoverCapture } from '../capture-recovery.mjs';
import { createInputCapture } from '../input-capture.mjs';
import { openRecording } from '../input-reader.mjs';
import { openBinaryTake } from '../take-reader.mjs';
import { regular } from '../input-json.mjs';
import { RecordingLibrary, handsPlace } from '../library.mjs';
import { createCaptureWriter as createJsonWriter } from './legacy-json-writer.mjs';
import { SCHEMAS } from '../input-format.mjs';
import { MAGIC, crc32, headFrame, frameChunk, encodeBody, encodeRecord, newMemory, decodeRecords } from '../take-codec.mjs';
import os from 'node:os';
import { createRequire } from 'node:module';
import { track, event, scratch, roundedFileIds } from './storage-fixtures.mjs';

const candidate = e => { const { clipSequence, ...rest } = e; return rest; };
const all = async reader => { const out = []; for await (const e of reader.events()) out.push(e); return out; };
const f32 = value => Array.isArray(value) ? value.map(f32) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ['captureTimeMs', 'publishTimeMs', 'hostTimeMs', 'offsetMs', 'trackingHz', 'arrivalMs', 'captureMs', 'publishMs', 'uncertaintyMs', 'sourceOriginMs'].includes(k) ? v : f32(v)])) : typeof value === 'number' && !Number.isInteger(value) ? Math.fround(value) : value;
let seed = 12345;
const noise = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822507) + 0x9e3779b9 | 0; return (seed >>> 0) / 4294967296; };
const point = (hand, joint, frame) => [0.1 * hand + 0.01 * joint + 0.05 * Math.sin(frame / 20 + joint) + noise() * 0.0005, 0.02 * joint + 0.03 * Math.cos(frame / 25) + noise() * 0.0005, -0.3 + 0.01 * joint + noise() * 0.0005];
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
  return { home, writer, saved, sent, file: new RecordingLibrary(home).paths(saved.id, 'xrtake').raw };
}

test('a take is saved as a binary file whose every value reads back as capture float32, with side records in order', async t => {
  const x = webxrTrack(), m = track('mouse'), k = track('keyboard');
  const { saved, file, sent: events } = await record(t, [x, m, k], function* () {
    let clicks = 0, typed = 0; for (let frame = 0; frame < 150; frame++) {
      yield webxrEvent(x, frame, 72, { radius: frame < 100 });
      if (frame % 30 === 7) yield event(m, frame * 1000 / 72 + 1, ++clicks, clicks);
      if (frame % 40 === 9) yield event(k, frame * 1000 / 72 + 2, ++typed, typed);
      if (frame === 60) yield event(m, frame * 1000 / 72 + 3, ++clicks, clicks, { type: 'gap', throughSequence: clicks, reason: 'dropped' });
    }
  }, 3);
  assert.match(file, /\.xrtake$/);
  const written = await fs.readFile(file); assert.equal(written.subarray(0, 8).toString('latin1'), 'XRTAKE4\n'); assert.deepEqual(written.subarray(0, 8), MAGIC); assert.equal(written.subarray(-8, -4).toString('latin1'), 'XEND');
  assert.deepEqual((await fs.readdir(path.dirname(file))).filter(n => n.startsWith('.partial')), []);
  const reader = await openRecording(file), read = await all(reader);
  assert.equal(reader.header.complete, true); assert.equal(reader.header.durationMs, 2999); assert.equal(read.length, events.length);
  events.forEach((e, i) => { const { clipSequence, ...got } = read[i], { clipSequence: sentClip, ...want } = f32(e); void sentClip; assert.deepEqual(got, want); assert.equal(clipSequence, i + 1); });
  assert.ok(Object.is(read.find(e => e.trackId === 'mouse').data.x, -0));
  for (const kind of ['keyboard', 'mouse']) assert.ok(read.some(e => e.trackId === kind));
  assert.ok(read.some(e => e.data.type === 'gap'), 'a gap keeps its place');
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

// The Desktop workload is the repository's tracker recording (5,615 frames in 78 s, 2,212 of them empty), cut at 60 s.
const rigEvents = async function* (track) {
  const { readHandsRecording, recordingDataRoot } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href);
  const frames = readHandsRecording(fileURLToPath(new URL('rig-2026-10-08.hands', recordingDataRoot))), start = frames[0].captureTimeMs; let count = 0;
  for (const frame of frames) {
    const offsetMs = frame.captureTimeMs - start, capture = 1000 + offsetMs, publish = 1000 + frame.hostTimeMs - start; if (offsetMs >= 59000) return;
    yield { trackId: track.trackId, trackSequence: ++count, offsetMs, sourceSequence: count, clocks: { captureMs: capture, publishMs: publish, arrivalMs: publish }, uncertaintyMs: null, origin: 'physical', data: { type: 'publication', sample: { sequence: count, captureTimeMs: capture, publishTimeMs: publish, frame: { type: 2, version: 2, seq: frame.seq, captureTimeMs: capture, hostTimeMs: publish, trackingHz: frame.trackingHz, capabilities: frame.capabilities, hands: frame.hands } } } };
  }
};
test('a 60 s two-hand Headset take is at most 3 MB and a 60 s Desktop take from the tracker recording at most 1.5 MB, and the reader alone opens with a no-op observer fast', async t => {
  const x = webxrTrack(), h = { ...track('hands'), bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 } };
  const headset = await record(t, [x], function* () { for (let frame = 0; frame < 60 * 72; frame++) yield webxrEvent(x, frame, 72); }, 60);
  const rig = []; for await (const e of rigEvents(h)) rig.push(e); assert.ok(rig.length > 4000 && rig.some(e => e.data.sample.frame.hands.length === 0) && rig.some(e => e.data.sample.frame.hands.length === 1));
  const desktop = await record(t, [h], () => rig, 60);
  const sizes = [(await fs.stat(headset.file)).size, (await fs.stat(desktop.file)).size];
  assert.ok(sizes[0] <= 3_000_000, `headset ${sizes[0]}`); assert.ok(sizes[1] <= 1_500_000, `desktop ${sizes[1]}`);
  const started = performance.now(), reader = await openRecording(headset.file, { observe: () => () => {} }), opened = performance.now() - started;
  assert.equal(reader.stats.events, 60 * 72); assert.ok(opened < 500, `open took ${opened} ms`); await reader.close();
  console.log(JSON.stringify({ fixture: 'synthetic-binary-take', headsetBytes: sizes[0], desktopBytes: sizes[1], noopObserverOpenMs: Math.round(opened) }));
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
  assert.equal(events.length, 204, 'every block that closed by the 3.5 s checkpoint'); assert.ok(events.every(e => e.offsetMs < 3400)); assert.equal(events.at(-1).clipSequence, 204); await reader.close();
  assert.deepEqual((await fs.readdir(path.dirname(files.take))).filter(n => n.includes('partial')), []);
  const entry = await recoverCapture(home, id); assert.equal(entry.id, id); assert.equal((await new RecordingLibrary(home).list()).length, 1);
  assert.equal((await recoverCapture(home, id)).revision, entry.revision);
});

test('a take killed on the coordinator\'s own cadence keeps everything but about the last second, wherever the kill falls between checkpoints', async t => {
  for (const kill of [2975, 3725, 4100, 4475]) {
    const home = await scratch(t), child = spawn(process.execPath, [fileURLToPath(new URL('./take-cadence.fixture.mjs', import.meta.url)), home, String(kill)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let error = ''; child.stderr.on('data', b => error += b); assert.equal(await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); }), 0, error);
    const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), reader = await openRecording(new RecordingLibrary(home).paths(id).take), events = await all(reader);
    assert.equal(reader.header.stopReason, 'interrupted'); await reader.close();
    const lost = kill - events.at(-1).offsetMs; assert.ok(lost <= 1000, `killed at ${kill} ms, the take ends at ${events.at(-1).offsetMs} ms: ${lost} ms lost`);
    events.forEach((e, i) => assert.equal(e.clipSequence, i + 1));
  }
});

test('recovery refuses a take whose writer is still alive, and an abandoned take with no complete chunk leaves nothing', async t => {
  const x = webxrTrack(), home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] });
  await assert.rejects(recoverCapture(home, writer.id), /No usable recording prefix/);
  writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1); await writer.checkpoint(1000);
  await assert.rejects(recoverCapture(home, writer.id), /alive/); await writer.abandon();
  assert.deepEqual(await new RecordingLibrary(home).list(), []);
  const empty = await createCaptureWriter(home, { tracks: [x] }); await empty.abandon();
  assert.equal(await fs.lstat(empty.file).then(() => true, () => false), false);
});

test('a take stopped before the second it was in drops the events past its end from chunks already written', async t => {
  const x = webxrTrack(), home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] });
  let ordinal = 0; for (let frame = 0; frame < 150; frame++) writer.enqueue(candidate(webxrEvent(x, frame, 60)), ++ordinal);
  await writer.advanceWatermark(2400); writer.sealPartial('late-test', 1500);
  const saved = await writer.finish(2400), reader = await openRecording(new RecordingLibrary(home).paths(saved.id, 'xrtake').raw), events = await all(reader);
  assert.equal(saved.duration, 1.5); assert.equal(reader.header.complete, false); assert.ok(events.length > 0 && events.every(e => e.offsetMs < 1500)); assert.equal(events.length, 90); await reader.close();
});

test('a value float32 cannot hold is refused when it is admitted, and the take before it is kept', async t => {
  const x = webxrTrack(), home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] });
  assert.ok(writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1));
  const wild = webxrEvent(x, 1, 60); wild.data.sample.hands[0].joints[0].position[0] = 1e40;
  assert.equal(writer.enqueue(candidate(wild), 2), false); assert.equal(writer.status.terminal.reason, 'invalid-input');
  const saved = await writer.finish(1000), reader = await openRecording(new RecordingLibrary(home).paths(saved.id, 'xrtake').raw);
  assert.equal(reader.stats.events, 1); await reader.close();
});

test('a signed zero in a hand id, handedness or frame number reads back as a signed zero', async t => {
  const h = { ...track('hands'), bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 } }, e = nativeEvent(h, 0, 60, 2);
  e.data.sample.frame.seq = -0; e.data.sample.frame.hands[0].id = -0; e.data.sample.frame.hands[0].handedness = -0; e.data.sample.frame.hands[1].id = 5; e.data.sample.frame.hands[1].handedness = 0;
  const { file } = await record(t, [h], function* () { yield e; }, 1), reader = await openRecording(file), [got] = await all(reader), frame = got.data.sample.frame;
  assert.ok(Object.is(frame.seq, -0)); assert.ok(Object.is(frame.hands[0].id, -0)); assert.ok(Object.is(frame.hands[0].handedness, -0));
  assert.equal(frame.hands[1].id, 5); assert.ok(Object.is(frame.hands[1].handedness, 0)); await reader.close();
});

test('the checksum is CRC-32 as zlib defines it, without needing a newer Node', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926); assert.equal(crc32(Buffer.alloc(0)), 0); assert.equal(crc32(Buffer.from('The quick brown fox jumps over the lazy dog')), 0x414fa339);
});

/** A take file made by hand from whole records, so a test can put in what the writer never would. */
async function handmade(t, tracks, records, count, extra = {}) {
  const dir = await scratch(t), file = path.join(dir, 'recordings', '33333333-3333-4333-8333-333333333333.xrtake'); await fs.mkdir(path.dirname(file), { recursive: true });
  const fields = { format: 'xrbuild-input-take', version: 4, id: '33333333-3333-4333-8333-333333333333', createdUtc: '2026-12-11T12:00:00.000Z', timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 100 }, owner: { pid: 1, startedAt: '2026-12-11T12:00:00.000Z', host: 'nowhere' }, tracks, ...extra };
  for (const key of Object.keys(fields)) if (fields[key] === undefined) delete fields[key];
  const head = headFrame(fields);
  await fs.writeFile(file, Buffer.concat([head, (await frameChunk(Buffer.concat(records), count)).frame])); return file;
}
test('a record that a checksum covers is still refused when it names the wrong kind of track or passes its event budget', async t => {
  const m = track('mouse'), x = webxrTrack(), wrong = { ...webxrEvent(x, 0, 60), clipSequence: 1 };
  await assert.rejects(openRecording(await handmade(t, [m], [encodeRecord(0, wrong, encodeBody(x, wrong), newMemory())], 1)), /Malformed take record/);
  const json = Buffer.from(JSON.stringify({ trackId: 'mouse', pad: 'a'.repeat(m.bounds.eventBytes) })), size = Buffer.alloc(4); size.writeUInt32LE(json.length);
  await assert.rejects(openRecording(await handmade(t, [m], [Buffer.concat([Buffer.from([0, 0]), size, json])], 1)), /Malformed take record/);
  const crowd = { ...webxrEvent(x, 0, 60), clipSequence: 1 }; crowd.data.sample.hands.push({ handedness: 'left', joints: crowd.data.sample.hands[0].joints });
  await assert.rejects(openRecording(await handmade(t, [x], [encodeRecord(0, crowd, encodeBody(x, crowd), newMemory())], 1)), /Malformed take record/);
});

/** Where each chunk starts in a take file, and where its index starts. */
function layout(bytes) {
  let at = 12 + bytes.readUInt32LE(8) + 4; const chunks = [];
  for (;;) { const tag = bytes.toString('latin1', at, at + 4); if (tag === 'CHNK') { chunks.push(at); at += 20 + bytes.readUInt32LE(at + 4); } else if (tag === 'TIME') at += 16; else break; }
  return { chunks, index: at };
}
test('damage in a finished take is refused wherever it is, and the same damage in a take that was cut short keeps the chunks before it', async t => {
  const x = webxrTrack(), { file } = await record(t, [x], function* () { for (let frame = 0; frame < 240; frame++) yield webxrEvent(x, frame, 60); }, 4);
  const bytes = await fs.readFile(file), { chunks, index } = layout(bytes), dir = path.dirname(file);
  assert.ok(chunks.length >= 4);
  const refused = async (name, edit, pattern) => { const copy = Buffer.from(bytes); edit(copy); const damaged = path.join(dir, name + '.xrtake'); await fs.writeFile(damaged, copy); await assert.rejects(openRecording(damaged), pattern, name); };
  await refused('later-chunk', copy => { copy[chunks[2] + 30] ^= 0xff; }, /damaged/);
  await refused('first-chunk', copy => { copy[chunks[0] + 30] ^= 0xff; }, /damaged/);
  await refused('index', copy => { copy[index + 14] ^= 0xff; }, /damaged/);
  await refused('index-checksum', copy => { copy[index + 8] ^= 0xff; }, /damaged/);
  await refused('seal-tag', copy => { copy[copy.length - 8] ^= 0xff; }, /damaged/);
  await refused('seal-length', copy => { copy[copy.length - 1] ^= 0xff; }, /damaged/);
  await refused('seal-tag-and-chunk', copy => { copy[copy.length - 7] ^= 0xff; copy[chunks[2] + 30] ^= 0xff; }, /damaged/);
  await refused('header-checksum', copy => { copy[12 + bytes.readUInt32LE(8)] ^= 0xff; }, /checksum/);
  const trailing = path.join(dir, 'trailing.xrtake'); await fs.writeFile(trailing, Buffer.concat([bytes, Buffer.from('x')]));
  await assert.rejects(openRecording(trailing), /Trailing|damaged/);
  // Without the index and seal the writer is taken to have stopped: the chunks before the bad one stand.
  const cut = Buffer.from(bytes.subarray(0, index)); cut[chunks[2] + 30] ^= 0xff; const cutFile = path.join(dir, 'cut.xrtake'); await fs.writeFile(cutFile, cut);
  const reader = await openRecording(cutFile), events = await all(reader); assert.equal(reader.header.stopReason, 'interrupted'); assert.equal(events.length, bytes.readUInt32LE(chunks[0] + 12) + bytes.readUInt32LE(chunks[1] + 12), 'exactly the two intact chunks'); await reader.close();
  // A file cut inside its index is only cut short, wherever the cut falls in the footer.
  for (const keep of [index + 3, index + 14, bytes.length - 9, bytes.length - 3]) { const torn = path.join(dir, `torn-${keep}.xrtake`); await fs.writeFile(torn, bytes.subarray(0, keep)); const r = await openRecording(torn); assert.equal(r.stats.sealed, false); assert.equal(r.stats.events, 240); await r.close(); }
});

const cutShort = async t => {
  const x = webxrTrack(), home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] });
  let ordinal = 0; for (let frame = 0; frame < 150; frame++) writer.enqueue(candidate(webxrEvent(x, frame, 60)), ++ordinal);
  await writer.checkpoint(2400); const before = await fs.readFile(writer.file); writer.sealPartial('stopped-early', 1500);
  return { writer, before, home };
};
const leftovers = async writer => (await fs.readdir(path.dirname(writer.file))).filter(n => n.includes('.trim'));
test('a stop inside a chunk that is already synced keeps the events before it, and never touches a file that is not its own staging', async t => {
  const { writer } = await cutShort(t); await fs.writeFile(writer.file + '.trim', 'foreign'); await fs.mkdir(writer.file + '.trim-1');
  const saved = await writer.finish(2400); assert.equal(saved.duration, 1.5);
  assert.equal(await fs.readFile(writer.file + '.trim', 'utf8'), 'foreign'); assert.ok((await fs.lstat(writer.file + '.trim-1')).isDirectory());
  const reader = await openRecording(writer.file); assert.equal((await all(reader)).length, 90); await reader.close();
});
test('a stop inside a synced chunk whose replacement cannot be put in place leaves the synced bytes whole and no staging behind', async t => {
  const { writer, before } = await cutShort(t), real = fs.rename;
  const renamed = mock.method(fs, 'rename', async (from, to) => { if (String(from).includes('.trim-')) throw new Error('rename refused'); return real(from, to); });
  try { await assert.rejects(writer.finish(2400), /rename refused/); } finally { renamed.mock.restore(); }
  assert.deepEqual((await fs.readFile(writer.file)).subarray(0, before.length), before, 'the synced bytes are exactly as they were'); assert.deepEqual(await leftovers(writer), []);
  assert.equal(writer.status.cleanupVerified, true);
  const reader = await openRecording(writer.file), events = (await all(reader)).filter(e => e.offsetMs < 1500); assert.equal(events.length, 90); await reader.close();
});
test('a take file replaced by another file is never sealed, trimmed or published over', async t => {
  const { writer, before } = await cutShort(t), moved = writer.file + '.moved';
  await fs.rename(writer.file, moved); await fs.writeFile(writer.file, 'someone else');
  await assert.rejects(writer.finish(2400), /no longer this take/);
  assert.equal(await fs.readFile(writer.file, 'utf8'), 'someone else'); assert.deepEqual((await fs.readFile(moved)).subarray(0, before.length), before);
  assert.equal(writer.status.cleanupVerified, true); assert.deepEqual(await leftovers(writer), []);
});
test('a writer whose file cannot be closed reports its cleanup as unverified, and never as done', async t => {
  const x = webxrTrack(), home = await scratch(t), real = fs.open; let handle = null, failing = true;
  const opened = mock.method(fs, 'open', async (...args) => { const h = await real(...args); if (String(args[0]).endsWith('.xrtake') && !handle) { handle = h; const close = h.close.bind(h); h.close = async () => { if (failing) throw new Error('close refused'); return close(); }; } return h; });
  try {
    const writer = await createCaptureWriter(home, { tracks: [x] }); writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1);
    await assert.rejects(writer.finish(1000), /close refused/); assert.equal(writer.status.cleanupVerified, false);
    // The file is sealed, but nothing verified its release: its owner note stays and recovery leaves it while this process lives.
    assert.equal(await fs.lstat(writer.file + '.owner').then(() => true, () => false), true); await assert.rejects(recoverCapture(home, writer.id), /alive/);
  } finally { opened.mock.restore(); failing = false; await handle.close(); }
});

const run = (script, args) => new Promise(resolve => { const child = spawn(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = ''; child.stdout.on('data', b => out += b); child.stderr.on('data', b => err += b); child.once('exit', code => resolve({ code, out, err })); });
test('the recovery command finds a take the panel saved in its own Hands folder, and only once its writer is gone', async t => {
  const home = await scratch(t), crashed = await run('./take-crash.fixture.mjs', [home, 'hands']); assert.equal(crashed.code, 0, crashed.err);
  const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), library = new RecordingLibrary(handsPlace(home));
  assert.deepEqual(await library.list(), []);
  const recovered = await run('../recover.mjs', ['--home', home, '--id', id]); assert.equal(recovered.code, 0, recovered.err);
  assert.equal(JSON.parse(recovered.out).id, id); assert.equal((await library.list()).length, 1);
});

test('a take is recovered while its panel still runs only once its writer has finished with it, under the name it was given', async t => {
  const x = webxrTrack(), home = await scratch(t), createdUtc = '2026-12-11T12:00:00.000Z', writer = await createCaptureWriter(home, { tracks: [x], createdUtc }), lock = path.join(home, 'recordings', '.library.lock');
  writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1); await writer.checkpoint(1000);
  // While the writer is publishing, the library is held, so nobody else publishes its file at the same time.
  const real = fs.link, linked = mock.method(fs, 'link', async (from, to) => { if (String(to).endsWith('.meta.json')) { await assert.rejects(recoverCapture(home, writer.id), /busy/); throw new Error('metadata refused'); } return real(from, to); });
  try { await assert.rejects(writer.finish(1000, 'user', 'Kept name'), /metadata refused/); } finally { linked.mock.restore(); }
  assert.equal(await fs.lstat(lock).then(() => true, () => false), false); assert.equal(writer.status.cleanupVerified, true);
  const entry = await recoverCapture(home, writer.id);
  assert.equal(entry.name, 'Kept name'); assert.equal(entry.format, 'xrtake'); assert.match(entry.sha256, /^[0-9a-f]{64}$/);
  const reader = await openRecording(writer.file); assert.equal(reader.header.complete, true); assert.equal(reader.hash, entry.sha256); await reader.close();
  // Returning the published take again needs the file it was committed with.
  assert.equal((await recoverCapture(home, writer.id)).id, writer.id);
  // A different finished take with the same ID, time and length is not the take that was published.
  const other = await createCaptureWriter(await scratch(t), { tracks: [x], id: writer.id, createdUtc }), changed = webxrEvent(x, 0, 60); changed.data.sample.hands[0].joints[0].position[0] += 0.25;
  other.enqueue(candidate(changed), 1); await other.finish(1000); await fs.copyFile(other.file, writer.file);
  await assert.rejects(recoverCapture(home, writer.id), /metadata conflict/);
});

test('a take without an owner in its head is refused', async t => {
  const x = webxrTrack(), e = { ...webxrEvent(x, 0, 60), clipSequence: 1 };
  const file = await handmade(t, [x], [encodeRecord(0, e, encodeBody(x, e), newMemory())], 1, { owner: undefined });
  await assert.rejects(openRecording(file), /Unsupported take header/);
  await assert.rejects(recoverCapture(path.dirname(path.dirname(file)), '33333333-3333-4333-8333-333333333333'), /Unsupported take header/);
});

test('a stray binary file never shadows a saved JSON take, and Delete removes the take the metadata names', async t => {
  const home = await scratch(t), h = track(), writer = await createJsonWriter(home, { tracks: [h] });
  writer.enqueue(candidate(event(h)), 1); const saved = await writer.finish(1000), library = new RecordingLibrary(home), stray = library.paths(saved.id, 'xrtake').take;
  await fs.writeFile(stray, 'not a take'); const entry = await library.entry(saved.id);
  assert.match(library.rawFile(entry), /\.json$/); assert.equal((await library.list()).length, 1);
  await library.edit('delete', { id: saved.id, revision: entry.revision });
  assert.equal(await fs.readFile(stray, 'utf8'), 'not a take'); assert.deepEqual(await library.list(), []);
});

test('a hand frame that the writer would refuse for its size is refused when it is read, and a count of hands the chunk cannot hold is refused before they are built', async t => {
  const small = { ...track('hands'), bounds: { eventBytes: 4096, stateItems: 255, textBytes: 0 } }, big = { ...nativeEvent(small, 0, 60, 2), clipSequence: 1 };
  await assert.rejects(openRecording(await handmade(t, [small], [encodeRecord(0, big, encodeBody(small, big), newMemory())], 1)), /exceeds its bound|Invalid/);
  const h = { ...track('hands'), bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 } }, one = { ...nativeEvent(h, 0, 60, 1), clipSequence: 1 }, record = Buffer.from(encodeRecord(0, one, encodeBody(h, one), newMemory()));
  assert.equal(record[64], 1); record[64] = 255;
  await assert.rejects(openRecording(await handmade(t, [h], [record], 1)), /Malformed take record/);
});

test('a chunk holds at most as many events as a reader builds at once, and a file that claims more is refused', async t => {
  const m = track('mouse'), x = webxrTrack(), { file } = await record(t, [x], function* () { for (let i = 0; i < 9000; i++) { const e = webxrEvent(x, 0, 60); e.data.sample.hands = []; yield { ...e, trackSequence: i + 1, offsetMs: 10 + i * 0.02, sourceSequence: i + 1, clocks: { ...e.clocks, captureMs: 1010 + i * 0.02 }, data: { ...e.data, sample: { ...e.data.sample, sequence: i + 1, captureTimeMs: 1010 + i * 0.02 } } }; } }, 1);
  const bytes = await fs.readFile(file), { chunks } = layout(bytes); assert.equal(chunks.length, 2); assert.equal(bytes.readUInt32LE(chunks[0] + 12), 8192);
  const reader = await openRecording(file); assert.equal(reader.stats.events, 9000); assert.equal((await all(reader)).length, 9000); await reader.close();
  const tiny = Buffer.concat([Buffer.from([0, 0]), Buffer.alloc(4), Buffer.from('{"trackId":"mouse"}')]); tiny.writeUInt32LE(19, 2);
  await assert.rejects(openRecording(await handmade(t, [m], Array.from({ length: 8193 }, () => tiny), 8193)), /exceeds its bound/);
});

test('a checkpoint is answered only while the take is still the file it was read from, including during the read it makes', async t => {
  const m = track('mouse'), { file } = await record(t, [m], function* () { yield event(m, 100, 1); yield event(m, 1500, 2, 2, { type: 'checkpoint', state: { known: false } }); yield event(m, 2600, 3); }, 3);
  const real = await fs.open(file, 'r'), stat = await regular(file), lead = Buffer.alloc(Math.min(65536, stat.size)); await real.read(lead, 0, lead.length, 0);
  let armed = false; const handle = { stat: () => real.stat(), read: async (...args) => { if (armed) { armed = false; await fs.utimes(file, new Date(), new Date(Date.now() + 60000)); } return real.read(...args); }, close: () => real.close() };
  const reader = await openBinaryTake({ absolute: file, stat, handle, observe: undefined, lead });
  try { armed = true; await assert.rejects(reader.checkpoint('mouse', 2000), /changed while pinned/); } finally { await reader.close(); }
});

const exists = file => fs.lstat(file).then(() => true, () => false);
test('a process that ends inside Save leaves a take recovery publishes, with or without its seal synced, and holds no library lock', async t => {
  for (const mode of ['sealed', 'sync']) {
    const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, mode]); assert.equal(exited.code, 0, exited.err);
    const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id), marker = files.take + '.owner';
    assert.equal(await exists(marker), mode === 'sync', 'the owner note stays until the seal is synced and the file closed'); assert.equal(await exists(path.join(home, 'recordings', '.library.lock')), false);
    assert.deepEqual(await new RecordingLibrary(home).list(), []);
    const entry = await recoverCapture(home, id); assert.equal(entry.id, id); assert.equal(await exists(marker), false, mode);
    const reader = await openRecording(files.take); assert.equal(reader.header.complete, true); assert.equal(reader.hash, entry.sha256); assert.equal(reader.stats.events, 60); await reader.close();
    assert.equal((await recoverCapture(home, id)).revision, entry.revision);
  }
});

test('a process that ends in Save while it holds the library lock leaves the lock to recovery of that take, which publishes the take once and frees the library', async t => {
  for (const mode of ['staged', 'linked']) {
    const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, mode]); assert.equal(exited.code, 0, exited.err);
    const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), library = new RecordingLibrary(home), lock = path.join(library.root, '.library.lock');
    assert.equal(JSON.parse(await fs.readFile(lock, 'utf8')).id, id, mode); await assert.rejects(library.locked(async () => {}, false, id), /busy/);
    const entry = await recoverCapture(home, id); assert.equal(entry.id, id); assert.equal(await exists(lock), false, mode);
    assert.deepEqual((await fs.readdir(library.root)).filter(name => name.includes('.partial-')), [], 'no staged metadata copy is left');
    const reader = await openRecording(library.paths(id).take); assert.equal(reader.hash, entry.sha256); await reader.close();
    assert.equal((await recoverCapture(home, id)).revision, entry.revision); assert.equal((await library.list()).length, 1);
    assert.equal((await library.edit('rename', { id, revision: entry.revision, name: 'Renamed' })).name, 'Renamed', 'the library takes edits again');
  }
});

test('recovery leaves a library lock that is live, was left by another take\'s operation or has an owner it cannot check, with the take unpublished', async t => {
  const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, 'linked']); assert.equal(exited.code, 0, exited.err);
  const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), library = new RecordingLibrary(home), lock = path.join(library.root, '.library.lock'), ended = await fs.readFile(lock, 'utf8'), note = JSON.parse(ended);
  const locks = [['', /cannot be checked/], ['another writer', /cannot be checked/], [JSON.stringify({ ...note, owner: { ...note.owner, host: 'another-computer' } }), /cannot be checked/],
    [JSON.stringify({ ...note, id: '44444444-4444-4444-8444-444444444444' }), /operation on recording 44444444-4444-4444-8444-444444444444/], [JSON.stringify({ ...note, owner: { ...note.owner, pid: process.pid } }), /busy/]];
  for (const [bytes, refusal] of locks) {
    await fs.writeFile(lock, bytes); await assert.rejects(recoverCapture(home, id), refusal);
    assert.equal(await fs.readFile(lock, 'utf8'), bytes); assert.equal((await fs.lstat(library.paths(id).meta)).nlink, 2, 'the staged copy stays linked');
  }
  await fs.writeFile(lock, ended); assert.equal((await recoverCapture(home, id)).id, id);
});

test('an owner note that is not this take\'s, or whose owner is another computer\'s, stops recovery until that is settled', async t => {
  const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, 'sync']); assert.equal(exited.code, 0, exited.err);
  const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id), marker = files.take + '.owner', note = JSON.parse(await fs.readFile(marker, 'utf8'));
  await fs.writeFile(marker, JSON.stringify({ ...note, owner: { ...note.owner, pid: note.owner.pid + 1 } })); await assert.rejects(recoverCapture(home, id), /owner note conflict/);
  await fs.writeFile(marker, JSON.stringify(note)); assert.equal((await recoverCapture(home, id)).id, id);
});

test('a take whose head and owner note both name another computer is recovered only when that is confirmed offline, and a note that is not a note is never a release', async t => {
  const x = webxrTrack(), home = await scratch(t), named = mock.method(os, 'hostname', () => 'another-computer');
  let writer; try { writer = await createCaptureWriter(home, { tracks: [x] }); } finally { named.mock.restore(); }
  writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1); await writer.checkpoint(1000); await writer.abandon();
  const marker = writer.file + '.owner', original = await fs.readFile(marker, 'utf8'); assert.equal(JSON.parse(original).owner.host, 'another-computer');
  await assert.rejects(recoverCapture(home, writer.id), /offline generation/);
  // A present note that holds nothing, or the wrong thing, is an owner nobody can name.
  for (const bad of ['null', '0', '[]', '"x"', '{"id":7}', '{']) { await fs.writeFile(marker, bad); await assert.rejects(recoverCapture(home, writer.id), /unreadable|Malformed|JSON|Invalid/, bad); }
  await fs.writeFile(marker, JSON.stringify({ id: writer.id, owner: { pid: 1, startedAt: 'x', host: 'another-computer' } })); await assert.rejects(recoverCapture(home, writer.id, { offlineGeneration: writer.id }), /conflict/);
  // The matching note is recovered only with the confirmation scoped to this take.
  await fs.writeFile(marker, original); await assert.rejects(recoverCapture(home, writer.id, { offlineGeneration: '22222222-2222-4222-8222-222222222222' }), /offline generation/); assert.deepEqual(await new RecordingLibrary(home).list(), []);
  assert.equal((await recoverCapture(home, writer.id, { offlineGeneration: writer.id })).id, writer.id); assert.equal(await exists(marker), false);
});

test('recovery removes only the owner note it read: a note that changed during recovery stays', async t => {
  const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, 'sync']); assert.equal(exited.code, 0, exited.err);
  const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id), marker = files.take + '.owner', note = JSON.parse(await fs.readFile(marker, 'utf8'));
  const real = fs.link, linked = mock.method(fs, 'link', async (from, to) => { if (String(to).endsWith('.meta.json')) await fs.writeFile(marker, JSON.stringify({ ...note, later: true })); return real(from, to); });
  try { assert.equal((await recoverCapture(home, id)).id, id); } finally { linked.mock.restore(); }
  assert.equal(JSON.parse(await fs.readFile(marker, 'utf8')).later, true);
});

test('recovery makes the verified file durable before any metadata names it: a refused sync publishes nothing and a retry publishes once', async t => {
  const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, 'sealed']); assert.equal(exited.code, 0, exited.err);
  const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id), open = fs.open;
  const opened = mock.method(fs, 'open', async (...args) => { const h = await open(...args); if (String(args[0]).endsWith('.xrtake') && args[1] === 'r+') h.sync = async () => { throw new Error('sync refused'); }; return h; });
  try { await assert.rejects(recoverCapture(home, id), /sync refused/); } finally { opened.mock.restore(); }
  assert.deepEqual(await new RecordingLibrary(home).list(), []); assert.equal(await exists(files.meta), false);
  const entry = await recoverCapture(home, id); assert.equal((await new RecordingLibrary(home).list()).length, 1); assert.equal((await recoverCapture(home, id)).revision, entry.revision);
});

test('a staged copy that cannot be examined is left alone, and one that cannot be closed keeps the take\'s cleanup unverified', async t => {
  const x = webxrTrack(), open = fs.open;
  const staged = async fault => {
    const home = await scratch(t), opened = mock.method(fs, 'open', async (...args) => { const h = await open(...args); if (String(args[0]).includes('.trim-')) fault(h); return h; });
    try {
      const writer = await createCaptureWriter(home, { tracks: [x] }); let ordinal = 0; for (let frame = 0; frame < 150; frame++) writer.enqueue(candidate(webxrEvent(x, frame, 60)), ++ordinal);
      await writer.checkpoint(2400); writer.sealPartial('stopped-early', 1500);
      return { writer, error: await writer.finish(2400).then(() => null, e => e) };
    } finally { opened.mock.restore(); }
  };
  const blind = await staged(h => { h.stat = async () => { throw new Error('stat refused'); }; });
  assert.match(blind.error?.message, /stat refused/); assert.equal((await leftovers(blind.writer)).length, 1, 'a path whose identity was never read is not removed');
  let held; const stuck = await staged(h => { held = h; const close = h.close.bind(h); h.close = async () => { await close(); throw new Error('staging close refused'); }; });
  assert.match(stuck.error?.message, /staging close refused/); assert.equal(stuck.writer.status.cleanupVerified, false); assert.deepEqual(await leftovers(stuck.writer), [], 'the staged copy it made is removed'); void held;
});

test('timeline frames are bounded on both sides: the writer counts them against its byte budget, and a reader refuses ones that repeat, run past the clip limit or outnumber the index bound', async t => {
  const x = webxrTrack(), home = await scratch(t), head = 20000, writer = await createCaptureWriter(home, { tracks: [x], limits: { bytes: 12000 } });
  let rejected = null, last = 0; for (let ms = 250; ms <= 60000 && !rejected; ms += 250) { try { await writer.checkpoint(ms); last = ms; } catch (e) { rejected = e; } }
  assert.match(rejected?.message, /timeline budget/, 'the checkpoint that cannot be recorded is refused, so the coordinator ends the capture with no later input'); assert.equal(writer.status.terminal.reason, 'capture-overflow');
  const written = await fs.readFile(writer.file), frames = written.toString('latin1').split('TIME').length - 1;
  assert.ok(frames > 0 && frames * 16 <= 12000 - 8192, `${frames} frames of 16 bytes after a 12,000-byte budget with 8,192 held back for the head`); assert.ok(frames === last / 250, 'one frame for each checkpoint that was accepted'); void head;
  const ended = await writer.finish(60000), sealed = await openRecording(new RecordingLibrary(home).paths(ended.id, 'xrtake').raw); assert.equal(sealed.header.complete, false); assert.equal(sealed.header.stopReason, 'capture-overflow'); assert.equal(sealed.header.durationMs, last, 'the take ends at the last verified checkpoint'); await sealed.close();
  const time = ms => { const f = Buffer.alloc(16); f.write('TIME', 0, 'latin1'); f.writeDoubleLE(ms, 4); f.writeUInt32LE(crc32(f.subarray(4, 12)), 12); return f; };
  const base = written.subarray(0, 12 + written.readUInt32LE(8) + 4), dir = path.dirname(writer.file);
  const opened = async (name, frames) => { const file = path.join(dir, name + '.xrtake'); await fs.writeFile(file, Buffer.concat([base, ...frames])); return file; };
  const repeated = await openRecording(await opened('repeated', [time(1000), time(1000), time(2000)])); assert.equal(repeated.header.durationMs, 1000, 'the repeat ends the checked prefix'); await repeated.close();
  await assert.rejects(openRecording(await opened('beyond', [time(601000)])), /No usable recording prefix/);
  const many = Array.from({ length: 16385 }, (_, i) => time(i + 1)); await assert.rejects(openRecording(await opened('many', many)), /timeline frames exceed/);
});


test('a quiet stretch before a kill is kept: the take lasts as long as its clock was known to run, with the events it had', async t => {
  const recorded = async (kill, quiet) => {
    const home = await scratch(t), ran = await run('./take-cadence.fixture.mjs', quiet === undefined ? [home, String(kill)] : [home, String(kill), String(quiet)]); assert.equal(ran.code, 0, ran.err);
    const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), file = new RecordingLibrary(home).paths(id).take, reader = await openRecording(file), events = await all(reader), header = reader.header; await reader.close();
    return { home, id, events, header, file };
  };
  const quiet = await recorded(4975, 1500);
  assert.equal(quiet.events.length, 109, 'every event there was'); assert.equal(quiet.events.at(-1).offsetMs, 1500);
  assert.equal(quiet.header.durationMs, 4250, 'the take lasts to its last checkpoint, not to its last event'); assert.equal(quiet.header.stopReason, 'interrupted');
  assert.equal((await recoverCapture(quiet.home, quiet.id)).duration, 4.25);
  for (const kill of [2975, 4475]) { const run = await recorded(kill); assert.ok(run.header.durationMs >= kill - 1000, `killed at ${kill} ms, the take lasts ${run.header.durationMs} ms`); assert.ok(run.events.at(-1).offsetMs < run.header.durationMs); }
  // A take with no chunk at all still lasts as far as its clock was known to run; a torn frontier frame is no frontier.
  const bytes = await fs.readFile(quiet.file), { chunks } = layout(bytes), first = chunks[0], head = bytes.subarray(0, first), dir = path.dirname(quiet.file);
  const frame = Buffer.alloc(16); frame.write('TIME', 0, 'latin1'); frame.writeDoubleLE(1750, 4); frame.writeUInt32LE(crc32(frame.subarray(4, 12)), 12);
  const only = path.join(dir, 'frontier-only.xrtake'); await fs.writeFile(only, Buffer.concat([head, frame])); const r = await openRecording(only); assert.equal(r.header.durationMs, 1750); assert.equal(r.stats.events, 0); await r.close();
  const torn = Buffer.from(frame); torn[14] ^= 0xff; const bad = path.join(dir, 'frontier-torn.xrtake'); await fs.writeFile(bad, Buffer.concat([head, torn])); await assert.rejects(openRecording(bad), /No usable recording prefix/);
  const none = path.join(dir, 'nothing.xrtake'); await fs.writeFile(none, head); await assert.rejects(openRecording(none), /No usable recording prefix/);
});

test('damage to both of a seal\'s fields is damage, a footer that is only partly there is a cut, and a saved take that lost its footer is refused', async t => {
  const x = webxrTrack(), { file, saved } = await record(t, [x], function* () { for (let frame = 0; frame < 240; frame++) yield webxrEvent(x, frame, 60); }, 4);
  const bytes = await fs.readFile(file), { index } = layout(bytes), dir = path.dirname(file), refused = async (name, edit) => { const copy = Buffer.from(bytes); edit(copy); const damaged = path.join(dir, name + '.xrtake'); await fs.writeFile(damaged, copy); await assert.rejects(openRecording(damaged), /damaged/, name); };
  await refused('both-seal-fields', copy => { copy[copy.length - 8] ^= 0xff; copy[copy.length - 1] ^= 0xff; });
  await refused('seal-and-index-length', copy => { copy[copy.length - 5] ^= 0xff; copy[copy.length - 3] ^= 0xff; });
  await refused('seal-and-checksum', copy => { copy[copy.length - 6] ^= 0xff; copy[index + 9] ^= 0xff; });
  for (const keep of [index + 1, index + 11, bytes.length - 8, bytes.length - 1]) { const cut = path.join(dir, `cut-${keep}.xrtake`); await fs.writeFile(cut, bytes.subarray(0, keep)); const r = await openRecording(cut); assert.equal(r.stats.sealed, false); assert.equal(r.stats.events, 240); await r.close(); }
  // What the library committed is the whole finished file: the same file with its footer cut off hashes differently.
  const cut = path.join(dir, 'lost-footer.xrtake'); await fs.writeFile(cut, bytes.subarray(0, index)); const r = await openRecording(cut); assert.notEqual(r.hash, saved.sha256); await r.close();
});

test('a take the writer has finished with is replaced only while it is still the file it held, and nothing but its own staging is ever removed, even when two files\' 64-bit IDs read as the same number', async t => {
  await roundedFileIds(t); const x = webxrTrack(), open = fs.open;
  const staged = async (during, expected) => {
    const home = await scratch(t); let after = null;
    const opened = mock.method(fs, 'open', async (...args) => {
      const h = await open(...args), name = String(args[0]);
      if (name.endsWith('.xrtake')) { const close = h.close.bind(h); h.close = async () => { const job = after; after = null; await close(); if (job) await job(); }; }
      if (name.includes('.trim-') && during.staged) { h.sync = async () => { await fs.rename(name, name + '.gone'); await fs.writeFile(name, 'foreign staging'); throw new Error('sync refused'); }; }
      return h;
    });
    try {
      const writer = await createCaptureWriter(home, { tracks: [x] }); let ordinal = 0; for (let frame = 0; frame < 150; frame++) writer.enqueue(candidate(webxrEvent(x, frame, 60)), ++ordinal);
      await writer.checkpoint(2400); const before = await fs.readFile(writer.file); writer.sealPartial('stopped-early', 1500);
      if (during.close) after = async () => { await fs.rename(writer.file, writer.file + '.moved'); await fs.writeFile(writer.file, 'foreign file'); };
      await assert.rejects(writer.finish(2400), expected);
      return { writer, before };
    } finally { opened.mock.restore(); }
  };
  const swapped = await staged({ close: true }, /no longer this take/);
  assert.equal(await fs.readFile(swapped.writer.file, 'utf8'), 'foreign file'); assert.deepEqual((await fs.readFile(swapped.writer.file + '.moved')).subarray(0, swapped.before.length), swapped.before);
  assert.deepEqual((await fs.readdir(path.dirname(swapped.writer.file))).filter(n => n.includes('.trim-')), [], 'the staged copy this writer made is removed');
  const failed = await staged({ staged: true }, /sync refused/), left = (await fs.readdir(path.dirname(failed.writer.file))).filter(n => n.includes('.trim-') && !n.endsWith('.gone'));
  assert.equal(left.length, 1); assert.equal(await fs.readFile(path.join(path.dirname(failed.writer.file), left[0]), 'utf8'), 'foreign staging', 'a file that took the staging name is left as found');
  assert.deepEqual((await fs.readFile(failed.writer.file)).subarray(0, failed.before.length), failed.before, 'the synced bytes stay whole');
});

test('what is budgeted for a frame is the frame as it will be read back, in float32: exactly its 5,913 serialized bytes fit, one fewer does not', async t => {
  // One hand of 21 joints at 0.1 and a radius of 0.01. Read back, 0.1 is 0.10000000149011612 and 0.01 is 0.009999999776482582: a frame of
  // 5,913 bytes of pretty JSON, where as written it is 4,569.
  const frame = (x, clipSequence = 1) => ({ trackId: x.trackId, trackSequence: 1, clipSequence, offsetMs: 0, sourceSequence: 1, clocks: { captureMs: 1000, publishMs: null, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'webxr-hands', sample: { sequence: 1, captureTimeMs: 1000, frameEpoch: 1, hands: [{ handedness: 'left', joints: Array.from({ length: 21 }, () => ({ valid: true, position: [0.1, 0.1, 0.1], radius: 0.01 })) }] } } });
  assert.equal(Buffer.byteLength(JSON.stringify(frame(webxrTrack()), null, 2)), 4569);
  const roundedJoint = { valid: true, position: [0.10000000149011612, 0.10000000149011612, 0.10000000149011612], radius: 0.009999999776482582 };
  for (const [budget, admitted] of [[5913, true], [5912, false]]) {
    const x = { ...webxrTrack(), bounds: { eventBytes: budget, stateItems: 255, textBytes: 0 } }, home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] });
    assert.equal(writer.enqueue(candidate(frame(x)), 1), admitted, `a budget of ${budget} bytes`);
    if (!admitted) { assert.equal(writer.status.terminal.reason, 'invalid-input'); await writer.abandon(); continue; }
    const saved = await writer.finish(1000), reader = await openRecording(new RecordingLibrary(home).paths(saved.id, 'xrtake').raw), [read] = await all(reader);
    assert.deepEqual(read.data.sample.hands[0].joints, Array.from({ length: 21 }, () => roundedJoint)); await reader.close();
  }
  // The take before a frame that does not fit is kept.
  const x = { ...webxrTrack(), bounds: { eventBytes: 5912, stateItems: 255, textBytes: 0 } }, home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [x] }), slim = frame(x);
  slim.data.sample.hands[0].joints.forEach(joint => { joint.position = [0.5, 0.25, 0.125]; });
  assert.ok(writer.enqueue(candidate(slim), 1)); const wide = frame(x); wide.trackSequence = 2; wide.offsetMs = 1; wide.clocks.captureMs = 1001; wide.data.sample.sequence = 2; wide.sourceSequence = 2; wide.data.sample.captureTimeMs = 1001;
  assert.equal(writer.enqueue(candidate(wide), 2), false); assert.equal(writer.status.terminal.reason, 'invalid-input');
  const saved = await writer.finish(1000), reader = await openRecording(new RecordingLibrary(home).paths(saved.id, 'xrtake').raw); assert.equal(reader.stats.events, 1); assert.deepEqual((await all(reader))[0].data.sample.hands[0].joints[1].position, [0.5, 0.25, 0.125]); await reader.close();
});

test('the index is budgeted whole: checkpoints are admitted only while the chunks a take can hold still fit the reader\'s index bound', async t => {
  const m = track('mouse'), home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [m], maxDurationSeconds: 120, limits: { events: 30000, bytes: 16 * 1024 * 1024 } }); let admitted = 0, ordinal = 0;
  for (let i = 0; i < 16400 && writer.status.admitting; i++) {
    const e = event(m, i + 1, i + 1, i + 1, { type: 'checkpoint', state: m.initialState }); if (writer.enqueue(candidate(e), ++ordinal)) admitted++;
    if (i % 100 === 99) await writer.advanceWatermark(e.offsetMs);
  }
  assert.equal(writer.status.terminal.reason, 'capture-overflow'); assert.ok(admitted > 15000 && admitted < 16384, `${admitted} checkpoints admitted`);
  const saved = await writer.finish(20000), reader = await openRecording(new RecordingLibrary(home).paths(saved.id, 'xrtake').raw);
  assert.equal(reader.stats.events, admitted); assert.equal(reader.header.complete, false); assert.equal(reader.header.stopReason, 'capture-overflow'); await reader.close();
});

test('a sparse track next to a dense one reports the right next frontier at every event, from the next chunk that holds it', async t => {
  const x = webxrTrack(), m = { ...track('mouse'), trackId: 'pointer' }, gaps = [3100, 41000, 41000.5], events = [];
  for (let frame = 0; frame < 3000; frame++) events.push(webxrEvent(x, frame, 60));
  gaps.forEach((offset, i) => events.push(event(m, offset, i + 1, i + 1))); events.sort((a, b) => a.offsetMs - b.offsetMs);
  const { file } = await record(t, [x, m, { ...track('mouse'), trackId: 'unused' }], () => events, 50), reader = await openRecording(file); assert.ok(reader.stats.indexEntries > 50);
  const next = offset => gaps.find(g => g >= offset); let seen = 0;
  for await (const e of reader.events()) { const frontier = reader.frontiers(); seen++; const want = next(e.offsetMs); if (e.trackId === 'pointer') continue; assert.equal(frontier.pointer, want, `at ${e.offsetMs}`); assert.equal(frontier.unused, undefined); assert.equal(frontier['webxr-hands'], e.offsetMs); }
  assert.equal(seen, events.length); await reader.close();
});

test('Save publishes the file it sealed: a different valid take that takes its place during the close is never published', async t => {
  const x = webxrTrack(), createdUtc = '2026-12-11T12:00:00.000Z', id = '33333333-3333-4333-8333-333333333333', open = fs.open;
  const other = await createCaptureWriter(await scratch(t), { tracks: [x], id, createdUtc }), changed = webxrEvent(x, 0, 60); changed.data.sample.hands[0].joints[0].position[0] += 0.25;
  other.enqueue(candidate(changed), 1); await other.finish(1000); const otherBytes = await fs.readFile(other.file);
  const home = await scratch(t); let swap = false;
  const opened = mock.method(fs, 'open', async (...args) => { const h = await open(...args); if (String(args[0]).endsWith('.xrtake')) { const close = h.close.bind(h); h.close = async () => { await close(); if (swap) { swap = false; const file = String(args[0]); await fs.rm(file); await fs.writeFile(file, otherBytes); } }; } return h; });
  try {
    const writer = await createCaptureWriter(home, { tracks: [x], id, createdUtc }); writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1); swap = true;
    await assert.rejects(writer.finish(1000), /changed after its owner was checked/);
    assert.deepEqual(await new RecordingLibrary(home).list(), []); assert.deepEqual(await fs.readFile(writer.file), otherBytes, 'the file that took its place is left as found'); assert.equal(await exists(new RecordingLibrary(home).paths(id).meta), false);
  } finally { opened.mock.restore(); }
});

test('recovery judges the owner again when the metadata is about to name the take: a note that appears or changes during its sync stops it', async t => {
  const open = fs.open;
  for (const [mode, expected] of [['sealed', /owner changed/], ['sync', /owner changed/]]) {
    const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, mode]); assert.equal(exited.code, 0, exited.err);
    const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id), marker = files.take + '.owner';
    const opened = mock.method(fs, 'open', async (...args) => { const h = await open(...args); if (String(args[0]).endsWith('.xrtake') && args[1] === 'r+') { const sync = h.sync.bind(h); h.sync = async () => { await sync(); const note = mode === 'sync' ? JSON.parse(await fs.readFile(marker, 'utf8')) : { id, owner: { pid: process.pid, startedAt: 'x', host: 'h' } }; await fs.writeFile(marker, JSON.stringify({ ...note, changed: true })); }; } return h; });
    try { await assert.rejects(recoverCapture(home, id), expected, mode); } finally { opened.mock.restore(); }
    assert.deepEqual(await new RecordingLibrary(home).list(), [], mode); assert.equal(await exists(files.meta), false, mode);
  }
});

test('recovery judges the owner again after the metadata is staged and before it is linked: a note that appears or changes then leaves no metadata and the note as it is', async t => {
  const open = fs.open;
  for (const mode of ['sealed', 'sync']) {
    const home = await scratch(t), exited = await run('./take-save-exit.fixture.mjs', [home, mode]); assert.equal(exited.code, 0, exited.err);
    const id = await fs.readFile(path.join(home, 'take-id'), 'utf8'), files = new RecordingLibrary(home).paths(id), marker = files.take + '.owner', written = [];
    const opened = mock.method(fs, 'open', async (...args) => {
      const h = await open(...args);
      if (String(args[0]).includes('.meta.json.partial-')) {
        const sync = h.sync.bind(h);
        h.sync = async () => { await sync(); const note = mode === 'sync' ? JSON.parse(await fs.readFile(marker, 'utf8')) : { id, owner: { pid: process.pid, startedAt: 'x', host: 'h' } }; const text = JSON.stringify({ ...note, changedWhileStaging: true }); await fs.writeFile(marker, text); written.push(text); };
      }
      return h;
    });
    try { await assert.rejects(recoverCapture(home, id), /owner changed/, mode); } finally { opened.mock.restore(); }
    assert.equal(written.length, 1, mode); assert.equal(await fs.readFile(marker, 'utf8'), written[0], mode + ': the note is left as it is');
    assert.deepEqual(await new RecordingLibrary(home).list(), [], mode); assert.equal(await exists(files.meta), false, mode);
    assert.deepEqual((await fs.readdir(path.dirname(files.take))).filter(n => n.includes('.meta.json')), [], mode + ': no staged metadata is left');
  }
});

test('the coordinator ends a quiet take whose timeline budget is spent at its last verified checkpoint, saves it once and frees the workspace', async t => {
  let now = 1000, releases = 0, ticker = null, checkpointing = null;
  const home = await scratch(t), mouse = track('mouse');
  const target = { targetId: 'app', targetEpoch: 'run', sessionId: 'session', headerId: 'header', kind: 'app', running: true, paused: false, changedAtMs: 1000, enabledKinds: ['mouse'], streams: [{ kind: 'mouse', id: 'm', epoch: 'one', lastSequence: 1, clockMapping: { offsetMs: 900, uncertaintyMs: 0 } }] };
  const snapshot = () => structuredClone({ targets: [target] });
  const adapter = {
    kind: 'mouse', supported: true, sources: s => s.streams.filter(x => x.kind === 'mouse'), sourceKey: s => s.id + ':' + s.epoch, unavailable: () => '', eligible: () => true, descriptor: () => mouse,
    observe(source) { let pending, closed = false; return { startAfterSequence: source.lastSequence, read: () => closed ? Promise.resolve(null) : new Promise(resolve => { pending = resolve; }), close() { closed = true; pending?.(null); pending = null; } }; },
    record: () => null,
  };
  const capture = createInputCapture({ workspace: home, capabilities: {
    inputCaptureTargetsV1: { version: 1, snapshot, subscribe(fn) { fn(snapshot()); return () => {}; } },
    inputActivityV1: { version: 1, available: () => true, reserveCapture() { return { release() { releases++; } }; } },
  } }, { adapters: [adapter], capabilityReason: 'missing', unsupportedReason: 'unsupported' }, {
    now: () => now, setInterval: fn => { ticker = fn; return null; }, clearInterval() {}, setTimeout: (fn, ms) => { const timer = setTimeout(fn, Math.min(ms, 2000)); timer.unref?.(); return timer; }, clearTimeout: timer => clearTimeout(timer),
    createWriter: async (root, options) => { const writer = await createCaptureWriter(root, { ...options, limits: { bytes: 12000 } }), checkpoint = writer.checkpoint.bind(writer); writer.checkpoint = ms => { const running = checkpoint(ms); checkpointing = running.then(() => {}, () => {}); return running; }; return writer; },
  });
  t.after(() => capture.close());
  await capture.start({ commandId: 'start', headerId: 'header', targetEpoch: 'run' });
  // The fake clock advances only as real checkpoints finish, so a slow disk cannot use the ticks up before the budget is spent.
  let ticks = 0; for (; ticks < 8000 && capture.status().phase === 'recording'; ticks++) { now += 25; ticker(); if (checkpointing) { const settled = await Promise.race([checkpointing.then(() => true), new Promise(resolve => setTimeout(resolve, 10000, false).unref())]); assert.ok(settled, 'a checkpoint settles'); checkpointing = null; } await new Promise(resolve => setImmediate(resolve)); }
  assert.ok(ticks < 8000, 'the timeline budget ended the take');
  const deadline = Date.now() + 10000; while (['recording', 'saving'].includes(capture.status().phase) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  const status = capture.status();
  assert.equal(status.phase, 'saved', JSON.stringify(status.error)); assert.equal(status.latestSavedPartialReason, 'capture-overflow'); assert.equal(releases, 1, 'the workspace is released once, after the writer is verifiably closed');
  const library = new RecordingLibrary(home), entries = await library.list(); assert.equal(entries.length, 1, 'one save');
  const file = library.paths(entries[0].id).take, bytes = await fs.readFile(file);
  const lasts = []; for (let i = 0; i + 16 <= bytes.length; i++) if (bytes.toString('latin1', i, i + 4) === 'TIME' && crc32(bytes.subarray(i + 4, i + 12)) === bytes.readUInt32LE(i + 12)) lasts.push(bytes.readDoubleLE(i + 4));
  assert.ok(lasts.length > 0); const reader = await openRecording(file);
  assert.equal(reader.header.complete, false); assert.equal(reader.header.stopReason, 'capture-overflow');
  assert.equal(reader.header.durationMs, Math.max(...lasts), 'the take ends at its last verified checkpoint, not at the later stop'); await reader.close();
});
