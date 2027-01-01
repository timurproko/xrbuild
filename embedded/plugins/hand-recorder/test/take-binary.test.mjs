import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { recoverCapture } from '../capture-recovery.mjs';
import { openRecording } from '../input-reader.mjs';
import { openBinaryTake } from '../take-reader.mjs';
import { regular } from '../input-json.mjs';
import { RecordingLibrary, handsPlace } from '../library.mjs';
import { createCaptureWriter as createJsonWriter } from './legacy-json-writer.mjs';
import { SCHEMAS } from '../input-format.mjs';
import { MAGIC, crc32, headFrame, frameChunk, encodeBody, encodeRecord, newMemory } from '../take-codec.mjs';
import { track, event, scratch } from './storage-fixtures.mjs';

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
  const { readHandsRecording } = await import(pathToFileURL(path.join(process.env.XRB_CORE, 'packages/runtime/test/recording.ts')).href);
  const frames = readHandsRecording(path.join(process.env.XRB_CORE, 'packages/sdk/test/data/rig-2026-10-08.hands')), start = frames[0].captureTimeMs; let count = 0;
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
  while (bytes.toString('latin1', at, at + 4) === 'CHNK') { chunks.push(at); at += 20 + bytes.readUInt32LE(at + 4); }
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
  const opened = mock.method(fs, 'open', async (...args) => { const h = await real(...args); if (String(args[0]).endsWith('.xrtake')) { handle = h; const close = h.close.bind(h); h.close = async () => { if (failing) throw new Error('close refused'); return close(); }; } return h; });
  try {
    const writer = await createCaptureWriter(home, { tracks: [x] }); writer.enqueue(candidate(webxrEvent(x, 0, 60)), 1);
    await assert.rejects(writer.finish(1000), /close refused/); assert.equal(writer.status.cleanupVerified, false);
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
  // While the writer holds the library to seal and publish, nobody else publishes its file.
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
