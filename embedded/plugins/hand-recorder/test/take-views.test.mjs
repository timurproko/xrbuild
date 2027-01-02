// Intent: XR2-1121 part player-reader. A take opens in one pass of its file, the viewer gets every recorded frame from a table
// kept by the file's identity, a tile reads only a small saved still, and a journal folder goes only when it is provably redundant.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCaptureWriter } from './legacy-json-writer.mjs';
import { createCaptureWriter as createBinaryWriter } from '../capture-writer.mjs';
import { RecordingLibrary, handsPlace } from '../library.mjs';
import { openRecording } from '../input-reader.mjs';
import { PointSampler } from '../framing.mjs';
import { FLOATS, encodeFrameTable, frameTableBuilder } from '../frame-table.mjs';
import { TakeChangedError, identityOf, readStill, pinnedRead, removeVerifiedJournal, stillPath, writeStill } from '../take-still.mjs';
import { createPanelExtension } from '../server.mjs';
import { RecordingLibraries } from '../library-set.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header, sample, scratch, roundedFileIds, ID } from './storage-fixtures.mjs';

const apiFile = process.env.XRB_PLUGIN_API;
const meta = JSON.parse(await fs.readFile(new URL('../xrb-plugin.json', import.meta.url), 'utf8'));
const vec = (x = 0, y = 0, z = 0) => [x, y, z];
const hand = (id, handedness, shift) => ({ id, handedness, grabbing: false, pinch: [false, false, false, false], keypoints: Array.from({ length: 21 }, (_, j) => vec(shift + j / 100, j / 50, 0.3)), scores: Array(21).fill(0.9), pinchPositions: Array(4).fill(vec()), grabPosition: vec(), palm: Array(4).fill(vec()) });
const frameAt = (seq, offset, hands) => ({ sequence: seq, captureTimeMs: 1000 + offset, publishTimeMs: 1000 + offset, frame: { type: 2, version: 2, seq, captureTimeMs: 1000 + offset, hostTimeMs: 1000 + offset, trackingHz: 60, capabilities: { pinch: true, grab: true, palm: true }, hands } });
const candidate = e => { const { clipSequence, ...rest } = e; return rest; };
const hashOf = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');
/** A left hand (id 1) always and a right hand (id 2) on odd frames, the right one listed first on every third frame. */
const usual = i => { const left = hand(1, -1, 0), right = hand(2, 1, 1); return i % 2 ? (i % 3 ? [left, right] : [right, left]) : [left]; };

/** A take saved by the Recorder's own writer: `count` frames 10 ms apart, each holding the hands `hands(i)` lists. */
async function save(userHome, count, { keepJournal = false, hands = usual, every = 100 } = {}) {
  const h = track(), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [h] });
  for (let i = 0; i < count; i++) {
    assert.ok(writer.enqueue(candidate(event(h, i * 10, i + 1, i + 1, { type: 'publication', sample: frameAt(i + 1, i * 10, hands(i)) })), i + 1));
    if (i % every === every - 1) await writer.checkpoint(i * 10);
  }
  await writer.checkpoint(count * 10);
  const move = fs.rename;
  if (keepJournal) fs.rename = async (from, ...rest) => { if (String(from).endsWith('.partial-' + writer.id)) throw new Error('the journal folder is held'); return move(from, ...rest); };
  try { return { writer, entry: await writer.finish(count * 10) }; } finally { fs.rename = move; }
}
async function service(t, userHome, extra = {}) {
  const { temporaryDirectory } = await import(pathToFileURL(createRequire(apiFile).resolve('@xr-build/plugin-api/testing-temp')).href);
  const workspace = await temporaryDirectory(t, { prefix: 'views-workspace' });
  const extension = await createPanelExtension({ version: 1, signal: new AbortController().signal, capabilities: {}, pluginApi: apiFile, workspace, userHome, ...extra, plugin: { id: 'hand-recorder', meta, sourceRoot: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') } });
  t.after(() => extension.close());
  return extension;
}
/** Counts how many times the take's own file is opened, and how many bytes are read from it, while `work` runs. */
async function reading(file, work) {
  const original = fs.open; let opens = 0, bytes = 0, blocks = 0;
  fs.open = async (name, ...rest) => {
    const handle = await original(name, ...rest);
    if (path.resolve(String(name)) === path.resolve(file)) {
      opens++; const read = handle.read.bind(handle);
      handle.read = async (...args) => { const result = await read(...args); bytes += result.bytesRead; blocks++; return result; };
    }
    return handle;
  };
  try { await work(); } finally { fs.open = original; }
  return { opens, bytes, blocks };
}
const floats = base64 => new Float32Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer);
const doubles = base64 => new Float64Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer);
const uints = base64 => new Uint32Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer);
/** The frame table of a take as the route builds it: from the events of the open's own pass. */
async function tableOf(file) {
  const builder = frameTableBuilder(), reader = await openRecording(file, { observe: builder.observe });
  try { return builder.result(reader.header.durationMs); } finally { await reader.close(); }
}
const rawOf = (userHome, id) => path.join(userHome, 'recordings', 'hands', `${id}.json`);

test('a take opens in one pass of its file, and a header or track descriptor stored after the events costs exactly one more read of those events', async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 1500), file = rawOf(userHome, entry.id), size = (await fs.stat(file)).size;
  const doc = JSON.parse(await fs.readFile(file, 'utf8')), { tracks, ...fields } = doc, { events, ...descriptor } = tracks[0];
  const late = path.join(userHome, 'late.json'), after = path.join(userHome, 'descriptor-last.json');
  await fs.writeFile(late, rawJSON({ tracks, ...fields }));
  await fs.writeFile(after, rawJSON({ ...fields, tracks: [{ events, ...descriptor }] }));
  assert.ok(size > 1000000, 'the take spans many blocks');
  const sequences = async reader => { const seen = []; for await (const e of reader.events()) seen.push(e.clipSequence); return seen; };
  for (const [name, source, passes] of [['usual', file, 1], ['header last', late, 2], ['descriptor last', after, 2]]) {
    const own = (await fs.stat(source)).size;
    let reader; const { bytes, blocks } = await reading(source, async () => { reader = await openRecording(source); });
    t.after(() => reader.close());
    assert.ok(blocks >= passes * Math.floor(own / 65536) && blocks <= passes * Math.ceil(own / 65536) + passes, `${name}: ${blocks} block reads of a ${own}-byte file for ${passes} pass(es)`);
    assert.ok(bytes <= passes * own, `${name}: opening read ${bytes} bytes of a ${own}-byte file, more than ${passes} read(s)`);
    assert.ok(bytes > (passes - 0.5) * own, `${name}: ${bytes} bytes read is fewer than the ${passes} read(s) the layout needs`);
    assert.equal(reader.hash, await hashOf(source), `${name}: the hash is the digest of the file bytes`);
    assert.equal(reader.stats.events, 1500);
    assert.deepEqual((await sequences(reader)).slice(0, 3), [1, 2, 3]);
  }
});

test('a version 2 take keeps the clock origin of its first capture whether its header comes before or after its samples', async t => {
  const dir = await scratch(t), fields = { kind: 'xrbuild-hand-session', version: 2, id: ID, source: { owner: 'core:fixture', id: 'native' }, sessionId: 'session-1', epoch: 'source-1', frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms' };
  const samples = [sample(5, 0), sample(6, 10)];
  const before = path.join(dir, 'header-first.json'), after = path.join(dir, 'samples-first.json');
  await fs.writeFile(before, rawJSON({ ...fields, samples })); await fs.writeFile(after, rawJSON({ samples, ...fields }));
  for (const file of [before, after]) {
    const reader = await openRecording(file); t.after(() => reader.close());
    assert.equal(reader.tracks[0].clock.mappings[0].sourceOriginMs, 1000, `${path.basename(file)}: the origin is the first capture time`);
    const seen = []; for await (const e of reader.events()) seen.push([e.offsetMs, e.clocks.captureMs]);
    assert.deepEqual(seen, [[0, 1000], [10, 1010]]);
  }
});

test('a large version 2 take opens in one pass when its header comes first and reads its samples one more time when the header comes last', { skip: !apiFile }, async t => {
  const dir = await scratch(t), fields = { kind: 'xrbuild-hand-session', version: 2, id: ID, source: { owner: 'core:fixture', id: 'native' }, sessionId: 'session-1', epoch: 'source-1', frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms' };
  const samples = Array.from({ length: 6000 }, (_, i) => sample(i + 1, i * 10));
  const first = path.join(dir, 'header-first.json'), last = path.join(dir, 'samples-first.json');
  await fs.writeFile(first, rawJSON({ ...fields, samples })); await fs.writeFile(last, rawJSON({ samples, ...fields }));
  const size = (await fs.stat(first)).size;
  assert.ok(size > 1_000_000, `${size} bytes spans many blocks`);
  for (const [file, passes] of [[first, 1], [last, 2]]) {
    let reader; const { bytes, blocks } = await reading(file, async () => { reader = await openRecording(file); }); t.after(() => reader.close());
    assert.equal(reader.stats.events, 6000);
    assert.ok(blocks >= passes * Math.floor(size / 65536) && blocks <= passes * Math.ceil(size / 65536) + passes, `${path.basename(file)}: ${blocks} block reads of a ${size}-byte file for ${passes} pass(es)`);
    assert.ok(bytes <= passes * size && bytes > (passes - 0.5) * size, `${path.basename(file)}: ${bytes} bytes read of ${size}, expected ${passes} pass(es)`);
  }
});

test('events are never yielded from a file edited in place after the first one, and stopping early still reports it', async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 1500), file = rawOf(userHome, entry.id);
  const edit = () => fs.utimes(file, new Date(), new Date(Date.now() + 5000));
  const reader = await openRecording(file); t.after(() => reader.close());
  const keeps = reader.events()[Symbol.asyncIterator]();
  assert.equal((await keeps.next()).done, false);
  await edit();
  await assert.rejects(keeps.next(), /changed while pinned/, 'not one more event is yielded from the edited file');
  const stops = await openRecording(file), early = stops.events()[Symbol.asyncIterator]();
  t.after(() => stops.close().catch(() => {}));
  assert.equal((await early.next()).done, false);
  await edit();
  await assert.rejects(early.return(), /changed while pinned/, 'a consumer that stops after the edit is still told');
});

test('the reader hands each checked event of a track to its observer during the open, in file order, and the observer\'s own errors stay its own', async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 300), file = rawOf(userHome, entry.id);
  const seen = []; let tracks = 0;
  const reader = await openRecording(file, { observe: track => { tracks++; return record => { seen.push(record.clipSequence); if (record.clipSequence === 3) throw new Error('the observer refuses'); }; } }).catch(error => error);
  assert.equal(reader instanceof Error, true, 'an observer that throws is not the reader\'s to hold');
  const quiet = []; const ok = await openRecording(file, { observe: () => record => quiet.push(record.clipSequence) }); t.after(() => ok.close());
  assert.equal(tracks, 1);
  assert.deepEqual(quiet.slice(0, 4), [1, 2, 3, 4]); assert.equal(quiet.length, 300);
  const replayed = []; for await (const e of ok.events()) replayed.push(e.clipSequence);
  assert.deepEqual(replayed, quiet, 'the observer saw exactly what events() yields');
  assert.ok(seen.length >= 3);
});

test('the frame table keeps every hand of every frame under the provider\'s own ids, whatever order they are listed in, and stores nothing for an absent hand', async t => {
  const userHome = await scratch(t);
  const crowd = i => i === 5 ? [hand(3, -1, 2), hand(2, 1, 1), hand(1, -1, 0)] : usual(i);
  const { entry } = await save(userHome, 120, { hands: crowd });
  const table = await tableOf(rawOf(userHome, entry.id));
  assert.equal(table.count, 120, 'no frame is dropped');
  assert.equal(table.times[119], 1190);
  // 120 frames: 60 even ones hold the left hand, 60 odd ones hold both (frame 5 holds three).
  assert.equal(table.entries, 60 + 60 * 2 + 1);
  assert.equal(table.offsets[1] - table.offsets[0], 1, 'frame 0 holds one hand');
  assert.equal(table.offsets[6] - table.offsets[5], 3, 'frame 5 holds three hands');
  const numbersOf = frame => Array.from(table.ids.subarray(table.offsets[frame], table.offsets[frame + 1]));
  assert.deepEqual(numbersOf(0), [0], 'the left hand is the first hand seen');
  assert.deepEqual(numbersOf(1).sort(), [0, 1]);
  assert.deepEqual(numbersOf(3).sort(), [0, 1], 'the right hand listed first in frame 3 is still the same hand');
  assert.deepEqual(numbersOf(5).sort(), [0, 1, 2], 'a third hand is kept, not dropped');
  const joint = (frame, at, joint, axis) => table.joints[((table.offsets[frame] + at) * 21 + joint) * 3 + axis];
  assert.ok(Math.abs(joint(0, 0, 5, 1) - 5 / 50) < 1e-6, 'a joint is its recorded y to float32 precision');
  const { x0, size } = table.view;
  assert.ok(x0 <= 0 && x0 + size >= 2.2 && size < 3, `the framing spans all hands, whose joints reach x 2.2: ${JSON.stringify(table.view)}`);
});

test('the frame table leaves an invalid joint as NaN and frames a take by its valid joints only, however long and empty it is', async t => {
  const userHome = await scratch(t);
  const sparse = i => i === 1234 ? [hand(1, -1, 0.5)] : [];
  const { entry } = await save(userHome, 3000, { hands: sparse });
  const table = await tableOf(rawOf(userHome, entry.id));
  assert.equal(table.count, 3000); assert.equal(table.entries, 1);
  const { x0, y0, size } = table.view;
  assert.ok(x0 <= 0.5 && x0 + size >= 0.7 && y0 <= 0 && y0 + size >= 0.4 && size < 0.6, `the one hand is inside a tight frame ${JSON.stringify(table.view)}`);
  const sampler = new PointSampler();
  for (let i = 0; i < 1000; i++) sampler.push(i / 1000, 0.5 * i / 1000);
  sampler.push(1000, 1000);
  assert.ok(sampler.framing().size > 1 && sampler.framing().size < 1.5, `one glitched joint does not widen the frame: ${sampler.framing().size}`);
  assert.equal(new PointSampler().framing(), null, 'no valid joint, no frame');
});

test('the skeleton route sends every frame, reads the take once for repeated, concurrent and edit requests, and reads again when the file is replaced by one of the same size', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 200), raw = rawOf(userHome, entry.id);
  const extension = await service(t, userHome), both = [];
  const first = await reading(raw, async () => { both.push(...await Promise.all([extension.request('skeleton', 'POST', { id: entry.id }), extension.request('skeleton', 'POST', { id: entry.id })])); });
  assert.equal(first.opens, 1, 'concurrent requests share one read');
  assert.equal(both[0].count, 200); assert.equal(doubles(both[0].times).length, 200); assert.equal(uints(both[0].offsets).length, 201);
  assert.equal(floats(both[0].joints).length, both[0].entries * 63); assert.equal(uints(both[0].ids).length, both[0].entries);
  assert.deepEqual(both[1], both[0]);
  const range = await extension.request('range', 'POST', { id: entry.id, revision: entry.revision, in: 0.2, out: 1.5 });
  await extension.request('rename', 'POST', { id: entry.id, revision: range.revision, name: 'Renamed' });
  assert.equal((await reading(raw, () => extension.request('skeleton', 'POST', { id: entry.id }))).opens, 0, 'an In, Out or name edit does not read the take again');
  // Same length, same modification time restored, different joint: only the change time tells.
  const before = await fs.stat(raw), text = (await fs.readFile(raw, 'utf8')).replace('0.3', '0.4');
  await fs.writeFile(raw, text); await fs.utimes(raw, before.atime, before.mtime);
  const after = await extension.request('skeleton', 'POST', { id: entry.id });
  assert.equal(floats(after.joints)[2].toFixed(1), '0.4', 'a replaced file is never answered from the old table');
});

test('a tile reads only its saved still, which holds the clearest pose and the framing of the take, and a still that is missing, damaged, framed with no size or from other bytes is rebuilt once', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 60), raw = rawOf(userHome, entry.id);
  const extension = await service(t, userHome), file = stillPath(raw);
  await fs.access(file);
  let answer;
  assert.equal((await reading(raw, async () => { answer = await extension.request('still', 'POST', { id: entry.id }); })).opens, 0, 'a tile never reads the take');
  assert.equal(answer.poster, 0); assert.equal(answer.frames[0].hands.length, 2, 'the clearest frame holds both hands'); assert.equal(answer.frames[0].hands[0].k.length, 21);
  const table = await extension.request('skeleton', 'POST', { id: entry.id });
  assert.deepEqual(answer.view, table.view, 'the still carries the framing the whole take is drawn in');
  const saved = JSON.parse(await fs.readFile(file, 'utf8'));
  const damage = {
    missing: () => fs.rm(file),
    damaged: () => fs.writeFile(file, '{"version":1,"size":1'),
    'no size': () => fs.writeFile(file, JSON.stringify({ ...saved, view: { x0: 0, y0: 0, size: 0 } })),
    'other bytes': async () => { const stat = await fs.stat(raw); await fs.writeFile(raw, (await fs.readFile(raw, 'utf8')).replace(/0\.3/g, '0.4')); await fs.utimes(raw, stat.atime, stat.mtime); },
  };
  for (const [name, spoil] of Object.entries(damage)) {
    await spoil();
    const rebuilt = await reading(raw, async () => { answer = await extension.request('still', 'POST', { id: entry.id }); });
    assert.equal(rebuilt.opens, 1, `${name}: read once to rebuild`);
    assert.equal(answer.poster, 0);
    assert.equal((await reading(raw, () => extension.request('still', 'POST', { id: entry.id }))).opens, 0, `${name}: later tiles read only the still`);
  }
  assert.equal(answer.frames[0].hands[0].k[0][2], 0.4, 'the rebuilt still shows the bytes now in the file');
});

test('a take\'s saved still is written while it is saved, from the read that verifies it', async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 40), raw = rawOf(userHome, entry.id);
  const saved = JSON.parse(await fs.readFile(stillPath(raw), 'utf8')), stat = await fs.stat(raw);
  assert.deepEqual([saved.identity.size, saved.identity.mtimeMs, saved.identity.ctimeMs], [stat.size, stat.mtimeMs, stat.ctimeMs]);
  assert.equal(saved.hands.length, 2);
});

test('a still is never published for a take that is gone or has changed since it was read', async t => {
  const dir = await scratch(t), raw = path.join(dir, `${ID}.json`);
  await fs.writeFile(raw, '{}');
  const identity = identityOf(await fs.lstat(raw));
  await fs.rm(raw);
  await assert.rejects(writeStill(raw, { view: null, hands: null }, identity), TakeChangedError, 'a pose read from a take that is gone is never answered as its picture');
  assert.deepEqual(await fs.readdir(dir), [], 'no still and no half-written one is left behind');
});

test('a still that cannot be written is still answered while the take is the one that was read', async t => {
  const dir = await scratch(t), raw = path.join(dir, `${ID}.json`);
  await fs.writeFile(raw, '{}'); await fs.mkdir(stillPath(raw));
  const value = await writeStill(raw, { view: null, hands: null }, identityOf(await fs.lstat(raw)));
  assert.equal(value.hands, null, 'the sidecar is unavailable, the verified pose is served');
  assert.deepEqual((await fs.readdir(dir)).sort(), [`${ID}.json`, `${ID}.still.json`], 'no half-written file is left behind');
});

test('the journal folder goes when a take is published and verified, and for an older take when its tile is first shown', { skip: !apiFile }, async t => {
  const userHome = await scratch(t);
  const fresh = await save(userHome, 30);
  await assert.rejects(fs.stat(fresh.writer.dir), { code: 'ENOENT' });
  const older = await save(userHome, 30, { keepJournal: true }), raw = rawOf(userHome, older.entry.id);
  await fs.stat(older.writer.dir); await fs.rm(stillPath(raw));
  const before = await fs.readFile(raw), extension = await service(t, userHome);
  await extension.request('still', 'POST', { id: older.entry.id });
  await assert.rejects(fs.stat(older.writer.dir), { code: 'ENOENT' });
  assert.deepEqual(await fs.readFile(raw), before, 'the take itself is never changed');
  const newer = await save(userHome, 30, { keepJournal: true });
  await extension.request('still', 'POST', { id: newer.entry.id });
  for (let wait = 0; wait < 100 && await fs.stat(newer.writer.dir).then(() => true, () => false); wait++) await new Promise(resolve => setTimeout(resolve, 50));
  await assert.rejects(fs.stat(newer.writer.dir), { code: 'ENOENT' }, 'a take that already has its still is tidied too');
});

test('startup skips a non-UUID partial folder and still removes a released journal of a deleted take', { skip: !apiFile, timeout: 5000 }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 10, { keepJournal: true });
  const library = new RecordingLibrary(handsPlace(userHome)), { raw, meta } = library.paths(entry.id);
  await fs.unlink(raw); await fs.unlink(meta);
  const invalid = path.join(library.root, '.partial-not-a-take');
  await fs.mkdir(invalid); await fs.writeFile(path.join(invalid, 'keep'), 'not a journal');
  const readdir = fs.readdir, remove = fs.rm;
  t.mock.method(fs, 'readdir', async (folder, options) => {
    const items = await readdir(folder, options);
    return folder === library.root && options?.withFileTypes ? items.sort((a, b) => Number(b.name === path.basename(invalid)) - Number(a.name === path.basename(invalid))) : items;
  });
  let finished;
  const removed = new Promise(resolve => { finished = resolve; });
  t.mock.method(fs, 'rm', async (target, options) => {
    const result = await remove(target, options);
    if (path.basename(target).startsWith(entry.id) && target.endsWith('.retired.json')) finished();
    return result;
  });
  await service(t, userHome);
  await removed;
  assert.equal(await fs.readFile(path.join(invalid, 'keep'), 'utf8'), 'not a journal');
  await assert.rejects(fs.access(writer.dir), { code: 'ENOENT' });
  assert.deepEqual(await library.list(), []);
});

test('a journal that is live, unreleased, recovered, owned, under recovery or whose hash is not the take\'s is left for recovery, by a tile and by Delete', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), h = track(), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [h] }), root = path.join(userHome, 'recordings', 'hands');
  writer.enqueue(candidate(event(h)), 1); await writer.checkpoint(100);
  assert.equal(await removeVerifiedJournal(root, writer.id, { raw: path.join(root, `${writer.id}.json`), hash: 'a'.repeat(64) }), false, 'a live capture keeps its journal');
  await writer.abandon();
  assert.equal(await removeVerifiedJournal(root, writer.id, { raw: path.join(root, `${writer.id}.json`), hash: 'a'.repeat(64) }), false, 'a take that never published keeps its journal');
  await fs.stat(writer.dir);
  const extension = await service(t, userHome);
  const marks = {
    'a recovered prefix': async (dir, manifest) => fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, recovery: { confirmedGeneration: manifest.generation, confirmedUtc: new Date().toISOString() } })),
    'a salvaged torn tail': async (dir, manifest) => fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, final: { ...manifest.final, header: { ...manifest.final.header, stopReason: 'recovered-prefix' } } })),
    'an owner lock': async dir => fs.writeFile(path.join(dir, 'owner.json'), '{}'),
    'a recovery lock': async dir => fs.writeFile(path.join(dir, '.recovery.lock'), ''),
    'another take\'s hash': async (dir, manifest) => fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, final: { ...manifest.final, hash: 'b'.repeat(64) } })),
  };
  for (const [name, mark] of Object.entries(marks)) for (const how of ['tile', 'delete']) {
    const kept = await save(userHome, 20, { keepJournal: true }), raw = rawOf(userHome, kept.entry.id);
    await mark(kept.writer.dir, JSON.parse(await fs.readFile(path.join(kept.writer.dir, 'manifest.json'), 'utf8')));
    if (how === 'tile') { await fs.rm(stillPath(raw)); await extension.request('still', 'POST', { id: kept.entry.id }); }
    else assert.deepEqual(await extension.request('delete', 'POST', { id: kept.entry.id, revision: kept.entry.revision }), { deleted: kept.entry.id });
    await fs.stat(kept.writer.dir).catch(() => assert.fail(`${name}: the journal was removed by a ${how}`));
  }
});

test('Delete removes the take, its still and its redundant journal, and a still that cannot be removed leaves the take whole to retry', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 30, { keepJournal: true }), root = path.join(userHome, 'recordings', 'hands');
  const extension = await service(t, userHome), sidecar = stillPath(rawOf(userHome, entry.id));
  await fs.rm(sidecar); await fs.mkdir(sidecar);
  await assert.rejects(extension.request('delete', 'POST', { id: entry.id, revision: entry.revision }));
  await fs.stat(rawOf(userHome, entry.id)); await fs.stat(writer.dir);
  assert.equal((await extension.request('skeleton', 'POST', { id: entry.id })).count, 30, 'the take still plays');
  await fs.rm(sidecar, { recursive: true });
  assert.deepEqual(await extension.request('delete', 'POST', { id: entry.id, revision: entry.revision }), { deleted: entry.id });
  assert.deepEqual((await fs.readdir(root)).filter(name => name.includes(entry.id)), []);
  await assert.rejects(fs.stat(writer.dir), { code: 'ENOENT' });
});

// Intent: XR2-1121 part player-reader: the viewer shows each recorded hand, whatever track it came from, and never a joint the page said was invalid.
test('each hand track of a take keeps its own frames, so one track\'s events never copy or cut off another\'s hands', () => {
  const builder = frameTableBuilder(), a = builder.observe(track('hands', 'a')), b = builder.observe(track('hands', 'b'));
  const publication = (trackId, offsetMs, clipSequence, hands) => ({ trackId, offsetMs, clipSequence, data: { type: 'publication', sample: frameAt(clipSequence, offsetMs, hands) } });
  for (const e of [publication('a', 0, 1, [hand(1, -1, 0)]), publication('a', 10, 3, [hand(1, -1, 0.1)]), publication('a', 20, 5, [hand(1, -1, 0.2)])]) a(e);
  for (const e of [publication('b', 10, 2, [hand(1, 1, 5)]), publication('b', 30, 6, [])]) b(e);
  const table = builder.result(30), [first, second] = table.tracks;
  assert.equal(table.count, 5); assert.equal(table.entries, 4, 'a hand recorded once is stored once');
  assert.deepEqual([Array.from(first.times), Array.from(first.offsets), Array.from(first.ids)], [[0, 10, 20], [0, 1, 2, 3], [0, 0, 0]], 'track a');
  assert.deepEqual([Array.from(second.times), Array.from(second.offsets), Array.from(second.ids)], [[10, 30], [0, 1, 1], [1]], 'track b: the event that lists no hand is a frame with none');
  assert.equal(second.joints[0], Math.fround(5)); assert.equal(first.joints[2 * FLOATS], Math.fround(0.2));
  const encoded = encodeFrameTable(table);
  assert.equal(encoded.tracks.length, 2); assert.equal(encoded.times, undefined, 'a take with several tracks answers one table per track');
});

test('an invalid joint of a WebXR hand is NaN in the table and never widens the framing', () => {
  const builder = frameTableBuilder(), watch = builder.observe(track('webxr-hands'));
  const joints = Array.from({ length: 21 }, (_, i) => i < 10 ? { valid: true, position: [i / 100, 1.3, -0.3], radius: 0.008 } : { valid: false, position: [900, 900, 900] });
  watch({ trackId: 'webxr-hands', offsetMs: 0, clipSequence: 1, data: { type: 'webxr-hands', sample: { hands: [{ handedness: 'left', joints }] } } });
  const table = builder.result(10);
  assert.equal(table.entries, 1);
  assert.equal(table.joints[9 * 3], Math.fround(0.09)); assert.ok(Number.isNaN(table.joints[10 * 3]) && Number.isNaN(table.joints[20 * 3 + 2]), 'an invalid joint is NaN');
  assert.ok(table.view.x0 + table.view.size < 5, `the page's invalid position does not widen the frame: ${JSON.stringify(table.view)}`);
});

test('an observer that throws fails the open with its own error, and one that does not sees every event in order', async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 10), file = rawOf(userHome, entry.id), seen = [];
  await assert.rejects(openRecording(file, { observe: () => record => { if (record.clipSequence === 3) throw new Error('the observer refuses'); } }), /the observer refuses/);
  const reader = await openRecording(file, { observe: () => record => seen.push(record.clipSequence) }); t.after(() => reader.close());
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('a mixed take never yields the payload read after an edit, even when the edit lands during that read', async t => {
  const userHome = await scratch(t), a = track('hands', 'a'), b = track('hands', 'b'), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [a, b] });
  for (let i = 0; i < 40; i++) { const h = i % 2 ? b : a; writer.enqueue(candidate(event(h, i * 10, Math.floor(i / 2) + 1, i + 1, { type: 'publication', sample: frameAt(Math.floor(i / 2) + 1, i * 10, [hand(1, -1, 0)]) })), i + 1); }
  await writer.checkpoint(400); const file = rawOf(userHome, (await writer.finish(400)).id);
  const original = fs.open; let armed = false;
  fs.open = async (name, ...rest) => {
    const handle = await original(name, ...rest);
    if (path.resolve(String(name)) === path.resolve(file)) {
      const read = handle.read.bind(handle);
      handle.read = async (...args) => { const result = await read(...args); if (armed) { armed = false; await fs.utimes(file, new Date(), new Date(Date.now() + 9000)); } return result; };
    }
    return handle;
  };
  let reader; try { reader = await openRecording(file); } finally { fs.open = original; }
  t.after(() => reader.close());
  assert.equal(reader.tracks.length, 2); assert.equal(reader.stats.events, 40, 'both tracks hold their events');
  const iterator = reader.events()[Symbol.asyncIterator](); assert.equal((await iterator.next()).done, false);
  armed = true;
  await assert.rejects(iterator.next(), /changed while pinned/, 'the event read while the file was edited is not yielded');
});

test('a tile for a frame with 255 hands stays within the small still both times it is asked for and reads only that', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), crowd = () => Array.from({ length: 255 }, (_, i) => hand(i + 1, i % 2 ? 1 : -1, i / 1000));
  const { entry } = await save(userHome, 4, { hands: crowd, every: 2 }), raw = rawOf(userHome, entry.id), extension = await service(t, userHome);
  const size = (await fs.stat(stillPath(raw))).size;
  assert.ok(size <= 64 * 1024, `the still written at save is ${size} bytes`);
  for (const visit of [1, 2]) {
    let answer; const { opens } = await reading(raw, async () => { answer = await extension.request('still', 'POST', { id: entry.id }); });
    assert.equal(opens, 0, `visit ${visit} reads only the still`);
    assert.ok(answer.frames[0].hands.length > 0 && answer.frames[0].hands.length <= 255, `visit ${visit} shows a pose`);
  }
});

test('a take with no still is read once for both its frames and its still, and a tile asked meanwhile joins that read', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 300), raw = rawOf(userHome, entry.id), extension = await service(t, userHome);
  await fs.rm(stillPath(raw));
  const size = (await fs.stat(raw)).size; let table, tile;
  const { opens, bytes } = await reading(raw, async () => {
    // The tile is asked once the table's read has begun: a tile read already under way cannot feed a table.
    let opened; const began = new Promise(resolve => { opened = resolve; }), open = fs.open;
    fs.open = async (file, ...rest) => { if (String(file) === raw) opened(); return open(file, ...rest); };
    try {
      const asked = extension.request('skeleton', 'POST', { id: entry.id });
      await began; tile = extension.request('still', 'POST', { id: entry.id });
      table = await asked; tile = await tile;
    } finally { fs.open = open; }
  });
  assert.equal(table.count, 300); assert.equal(tile.poster, 0);
  assert.equal(opens, 1, 'one open serves the table and the still');
  assert.ok(bytes <= size + 65536, `${bytes} bytes read of a ${size}-byte file: one pass`);
  await fs.access(stillPath(raw));
});

test('a still is not published for a file that was replaced by another with the same size and time, and one is stamped with the file found at publication', async t => {
  const dir = await scratch(t), raw = path.join(dir, `${ID}.json`);
  await fs.writeFile(raw, '{"a":1}');
  const verified = identityOf(await fs.lstat(raw)), other = path.join(dir, 'other.json');
  await fs.writeFile(other, '{"a":2}'); await fs.utimes(other, (await fs.stat(raw)).atime, (await fs.stat(raw)).mtime);
  await fs.rm(raw); await fs.rename(other, raw);
  await assert.rejects(writeStill(raw, { view: null, hands: null }, verified), TakeChangedError);
  assert.deepEqual(await fs.readdir(dir), [`${ID}.json`], 'a different file number is a different take');
  const now = identityOf(await fs.lstat(raw));
  await assert.rejects(writeStill(raw, { view: null, hands: null }, { ...now, ctimeMs: now.ctimeMs - 5 }), TakeChangedError, 'a change time that moved is a change');
  await writeStill(raw, { view: null, hands: null }, now);
  assert.deepEqual(JSON.parse(await fs.readFile(stillPath(raw), 'utf8')).identity, now, 'the still carries the identity found at publication');
});

test('a journal is left when the take was replaced after it was hashed or a recovery lock was taken between the checks, and no lock of ours is left behind', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 20, { keepJournal: true }), raw = rawOf(userHome, entry.id), root = path.dirname(raw);
  const manifest = JSON.parse(await fs.readFile(path.join(writer.dir, 'manifest.json'), 'utf8')), identity = identityOf(await fs.lstat(raw));
  await fs.writeFile(raw, (await fs.readFile(raw, 'utf8')).replace('0.3', '0.4'));
  assert.equal(await removeVerifiedJournal(root, entry.id, { raw, hash: manifest.final.hash, identity }), false, 'the hash named belongs to bytes that are gone');
  await fs.stat(writer.dir); await assert.rejects(fs.stat(path.join(writer.dir, '.recovery.lock')), { code: 'ENOENT' });
  const lockFile = path.join(writer.dir, '.recovery.lock'); await fs.writeFile(lockFile, '');
  assert.equal(await removeVerifiedJournal(root, entry.id, { raw }), false, 'recovery holds the folder');
  await fs.stat(lockFile);
});

test('a tile and Delete asked together leave the take deleted and Delete answered', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 30, { keepJournal: true }), extension = await service(t, userHome);
  await fs.rm(stillPath(rawOf(userHome, entry.id)));
  const [, deleted] = await Promise.allSettled([extension.request('still', 'POST', { id: entry.id }), extension.request('delete', 'POST', { id: entry.id, revision: entry.revision })]);
  assert.deepEqual(deleted.value, { deleted: entry.id }, String(deleted.reason));
  await assert.rejects(fs.stat(writer.dir), { code: 'ENOENT' });
});

test('a save refuses a take edited after its verifying read and before it is published', { skip: !apiFile }, async t => {
  // The staged file is looked at a fixed number of times per save; the edit lands just before the look that follows the verifying read.
  const saving = async (userHome, editAt) => {
    let looks = 0; const real = fs.lstat;
    fs.lstat = async (target, ...rest) => {
      if (String(target).endsWith('assembled.json') && ++looks === editAt) await fs.appendFile(String(target), ' ');
      return real(target, ...rest);
    };
    try { const result = await save(userHome, 20).then(() => 'saved', error => error.message); return { looks, result }; } finally { fs.lstat = real; }
  };
  const counted = await saving(await scratch(t), 0);
  assert.equal(counted.result, 'saved');
  const edited = await saving(await scratch(t), counted.looks - 1);
  assert.match(edited.result, /changed after it was verified/, 'the hash of the verifying read never vouches for other bytes');
});

test('Delete waits for a tile\'s clean-up of the same take and then finds the journal gone, never leaving a take removed and its journal recoverable', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 30, { keepJournal: true }), raw = rawOf(userHome, entry.id), extension = await service(t, userHome);
  let release; const gate = new Promise(resolve => { release = resolve; }); let paused;
  const reached = new Promise(resolve => { paused = resolve; }), open = fs.open;
  fs.open = async (target, ...rest) => { if (String(target) === raw && !paused.done) { paused.done = true; paused(); await gate; } return open(target, ...rest); };
  try {
    await extension.request('still', 'POST', { id: entry.id });
    await reached;
    const deleting = extension.request('delete', 'POST', { id: entry.id, revision: entry.revision });
    await new Promise(resolve => setTimeout(resolve, 100)); release();
    assert.deepEqual(await deleting, { deleted: entry.id });
  } finally { fs.open = open; release(); }
  await assert.rejects(fs.stat(writer.dir), { code: 'ENOENT' }, 'the journal went with the take, whichever cleared it');
  await assert.rejects(fs.stat(raw), { code: 'ENOENT' });
});

test('a viewer asking for a take whose tile is queued behind another take starts it at once and reads it once', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), first = await save(userHome, 40), second = await save(userHome, 40), extension = await service(t, userHome);
  const one = rawOf(userHome, first.entry.id), two = rawOf(userHome, second.entry.id);
  await fs.rm(stillPath(one)); await fs.rm(stillPath(two));
  let release; const gate = new Promise(resolve => { release = resolve; }); let opensOfTwo = 0, blocked; const held = new Promise(resolve => { blocked = resolve; });
  const open = fs.open;
  fs.open = async (target, ...rest) => {
    if (String(target) === two) opensOfTwo++;
    if (String(target) === one) { blocked(); await gate; }
    return open(target, ...rest);
  };
  try {
    const tileOne = extension.request('still', 'POST', { id: first.entry.id });
    await held;
    const tileTwo = extension.request('still', 'POST', { id: second.entry.id });
    const late = new Promise((_, reject) => setTimeout(() => reject(new Error('the viewer waited behind the other take\'s tile')), 5000).unref());
    const table = await Promise.race([extension.request('skeleton', 'POST', { id: second.entry.id }), late]);
    assert.equal(table.count, 40, 'the viewer was answered while the other take\'s read was still held');
    assert.equal(opensOfTwo, 1, 'the queued tile job was promoted: one open makes the table and the still');
    assert.equal((await tileTwo).poster, 0);
    release(); await tileOne;
  } finally { fs.open = open; release(); }
});

test('a legal sparse take of sixteen hand tracks opens with every frame: 255-hand snapshots on fifteen and thousands of empty updates on the last', () => {
  const builder = frameTableBuilder(), publication = (trackId, offsetMs, clipSequence, hands) => ({ trackId, offsetMs, clipSequence, data: { type: 'publication', sample: frameAt(clipSequence, offsetMs, hands) } });
  const watchers = Array.from({ length: 16 }, (_, i) => builder.observe(track('hands', `t${i}`)));
  for (let i = 0; i < 15; i++) watchers[i](publication(`t${i}`, 0, i + 1, Array.from({ length: 255 }, (_, k) => hand(k + 1, k % 2 ? 1 : -1, k / 1000))));
  for (let i = 0; i < 13200; i++) watchers[15](publication('t15', 10 + i, 16 + i, []));
  const planned = builder.plan().bytes, table = builder.result(20000), encoded = encodeFrameTable(table);
  assert.equal(table.count, 15 + 13200, 'no frame is dropped'); assert.equal(table.entries, 15 * 255);
  const held = table.tracks.reduce((sum, part) => sum + part.times.byteLength + part.offsets.byteLength + part.ids.byteLength + part.joints.byteLength, 0);
  assert.equal(planned, held, 'the bytes reported before allocating are the bytes allocated');
  assert.ok(held < 6_000_000, `${held} bytes; copying each snapshot into each of the 13200 frames would take ${13200 * 15 * 255 * 4} bytes of references alone`);
  assert.equal(encoded.tracks.length, 16);
});

test('a take edited in place after it was linked into the library, with its size and modification time put back, is not reported as saved, gets no still and keeps its journal', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), edited = [], real = fs.unlink;
  // The staged file is unlinked right after the link; the edit lands then, as a later change would.
  fs.unlink = async (target, ...rest) => {
    const done = await real(target, ...rest);
    if (String(target).endsWith('assembled.json')) {
      const journal = path.dirname(String(target)), file = path.join(path.dirname(journal), `${path.basename(journal).slice('.partial-'.length)}.json`);
      const before = await fs.stat(file), bytes = await fs.readFile(file); bytes[bytes.length >> 1] ^= 1;
      await fs.writeFile(file, bytes); await fs.utimes(file, before.atime, before.mtime); edited.push(file);
    }
    return done;
  };
  try { await assert.rejects(save(userHome, 20), /changed after it was linked/, 'the save is interrupted, not completed'); } finally { fs.unlink = real; }
  assert.equal(edited.length, 1);
  const root = path.dirname(edited[0]), names = await fs.readdir(root);
  assert.ok(names.some(name => name.startsWith('.partial-')), 'the journal is kept');
  assert.ok(!names.some(name => name.endsWith('.still.json')), 'no still for bytes nobody verified');
  assert.equal((await new RecordingLibrary(handsPlace(userHome)).list()).length, 0, 'no metadata was published for it');
});

test('a take that grows between the look at its path and the open is refused before anything is hashed', { skip: !apiFile }, async t => {
  const dir = await scratch(t), file = path.join(dir, 'take.json'), open = fs.open;
  await fs.writeFile(file, 'a'.repeat(4096));
  fs.open = async (target, ...rest) => { if (path.resolve(String(target)) === path.resolve(file)) await fs.appendFile(file, 'b'); return open(target, ...rest); };
  try { await assert.rejects(pinnedRead(file), /not the expected file/); } finally { fs.open = open; }
});

test('a take edited after its digest was checked, while its metadata is being written, is not completed and keeps its journal', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), write = RecordingLibrary.prototype.writeMeta; let edited = null;
  // The digest was checked and the file bound; the edit lands during the next publication step, with size and modification time put back.
  RecordingLibrary.prototype.writeMeta = async function (id, ...rest) {
    const file = path.join(this.root, `${id}.json`), before = await fs.stat(file), bytes = await fs.readFile(file); bytes[bytes.length >> 1] ^= 1;
    await fs.writeFile(file, bytes); await fs.utimes(file, before.atime, before.mtime); edited = file;
    return write.call(this, id, ...rest);
  };
  try { await assert.rejects(save(userHome, 20), /changed before it was completed/); } finally { RecordingLibrary.prototype.writeMeta = write; }
  const names = await fs.readdir(path.dirname(edited));
  assert.ok(names.some(name => name.startsWith('.partial-')), 'the journal is kept');
  assert.ok(!names.some(name => name.endsWith('.still.json')), 'no still for bytes nobody verified');
  assert.equal((await new RecordingLibrary(handsPlace(userHome)).list()).length, 0, 'the metadata this attempt published is taken back, so the failed save is not listed');
});

test('a take edited after the retirement proof was written but before the journal folder is renamed is not retired, and its journal stays whole', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 20, { keepJournal: true }), raw = rawOf(userHome, entry.id), root = path.dirname(raw);
  const writeFile = fs.writeFile; let edited = false;
  fs.writeFile = async (target, ...rest) => {
    const done = await writeFile(target, ...rest);
    if (String(target).endsWith('.retired.json') && !edited) { edited = true; const before = await fs.stat(raw), bytes = await fs.readFile(raw); bytes[bytes.length >> 1] ^= 1; await writeFile(raw, bytes); await fs.utimes(raw, before.atime, before.mtime); }
    return done;
  };
  try { await assert.rejects(removeVerifiedJournal(root, entry.id, { raw }), /changed after it was verified/); } finally { fs.writeFile = writeFile; }
  assert.ok(edited); await fs.access(writer.dir);
  await assert.rejects(fs.stat(path.join(writer.dir, '.recovery.lock')), { code: 'ENOENT' }, 'the claim this clean-up took is released');
  assert.deepEqual((await fs.readdir(path.join(root, '.retired'))).filter(name => name.startsWith(entry.id)), [], 'no copy and no proof are left behind');
});

// The swap lands after the claim handle is closed (a folder with an open claim cannot be renamed on Windows) and before the folder is retired.
test('a journal folder swapped for another after it was verified is not retired, and the swapped-in folder and its claim are left alone, even when their 64-bit IDs read as the same number', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 20, { keepJournal: true }), raw = rawOf(userHome, entry.id), root = path.dirname(raw);
  await roundedFileIds(t);
  const aside = `${writer.dir}-aside`, writeFile = fs.writeFile; let swapped = false;
  fs.writeFile = async (target, ...rest) => {
    if (String(target).endsWith('.retired.json') && !swapped) { swapped = true; await fs.rename(writer.dir, aside); await fs.mkdir(writer.dir); await writeFile(path.join(writer.dir, 'other.txt'), 'x'); await writeFile(path.join(writer.dir, '.recovery.lock'), 'theirs'); }
    return writeFile(target, ...rest);
  };
  try { await assert.rejects(removeVerifiedJournal(root, entry.id, { raw }), /Journal folder changed after it was verified/); } finally { fs.writeFile = writeFile; }
  assert.ok(swapped); await fs.access(path.join(writer.dir, 'other.txt')); await fs.access(aside);
  assert.equal(await fs.readFile(path.join(writer.dir, '.recovery.lock'), 'utf8'), 'theirs', 'the other claimant keeps its claim');
  assert.deepEqual((await fs.readdir(path.join(root, '.retired'))).filter(name => name.startsWith(entry.id)), [], 'no copy and no proof are left for this take');
});

test('a save whose metadata is staged for a file that then changes never makes the take visible', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), open = fs.open, link = fs.link, edited = [], linked = [];
  // The raw file is edited right after the metadata was staged and synced, before it would be linked; the final name must never exist.
  fs.open = async (target, ...rest) => {
    const handle = await open(target, ...rest);
    if (/\.meta\.json\.partial-/.test(String(target))) {
      const sync = handle.sync.bind(handle), file = String(target).replace(/\.meta\.json\.partial-.*$/, '.json');
      handle.sync = async () => { await sync(); const before = await fs.stat(file), bytes = await fs.readFile(file); bytes[bytes.length >> 1] ^= 1; await fs.writeFile(file, bytes); await fs.utimes(file, before.atime, before.mtime); edited.push(file); };
    }
    return handle;
  };
  fs.link = async (from, to, ...rest) => { if (String(to).endsWith('.meta.json')) linked.push(String(to)); return link(from, to, ...rest); };
  try { await assert.rejects(save(userHome, 20), /changed before it was completed/); } finally { fs.open = open; fs.link = link; }
  assert.equal(edited.length, 1); assert.deepEqual(linked, [], 'the metadata name was never linked');
  assert.equal((await new RecordingLibrary(handsPlace(userHome)).list()).length, 0);
});

test('a save whose file disappears while its metadata is written is refused, leaves the other takes listable and keeps its journal', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry: kept } = await save(userHome, 20), write = RecordingLibrary.prototype.writeMeta; let gone = null;
  RecordingLibrary.prototype.writeMeta = async function (id, ...rest) {
    const file = path.join(this.root, `${id}.json`); gone = file;
    const result = await write.call(this, id, ...rest); await fs.rm(file); return result;
  };
  try { await assert.rejects(save(userHome, 20)); } finally { RecordingLibrary.prototype.writeMeta = write; }
  const names = await fs.readdir(path.dirname(gone));
  assert.ok(names.some(name => name.startsWith('.partial-')), 'the journal is kept');
  assert.deepEqual((await new RecordingLibrary(handsPlace(userHome)).list()).map(item => item.id), [kept.id], 'only the earlier take is listed');
});

test('a journal copy whose removal failed is removed by the next clean-up of the same take and frees its space, and no other folder is touched, even one whose 64-bit ID reads as the same number', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 20, { keepJournal: true }), raw = rawOf(userHome, entry.id), root = path.dirname(raw);
  await roundedFileIds(t);
  // Folders that only look like this take's retired copy: beside the journals, and inside the folder retired copies go to, under another take's number.
  const unproven = path.join(root, '.retired', `${entry.id}-${'2'.repeat(36)}`), lookalike = path.join(root, `.retired-${entry.id}-${'0'.repeat(36)}`), other = path.join(root, '.retired', `${ID}-${'0'.repeat(36)}`);
  await fs.mkdir(lookalike); await fs.mkdir(other, { recursive: true });
  // An ordinary folder under this take's retired-copy name with no proof that it was retired as redundant may be something else: it stays.
  await fs.mkdir(unproven); await fs.writeFile(path.join(unproven, 'manifest.json'), '{}');
  // Proof files that prove nothing: one that cannot be read, and one naming another directory.
  const malformed = path.join(root, '.retired', `${entry.id}-${'3'.repeat(36)}`), foreign = path.join(root, '.retired', `${entry.id}-${'4'.repeat(36)}`);
  await fs.mkdir(malformed); await fs.writeFile(`${malformed}.retired.json`, '{');
  await fs.mkdir(foreign); await fs.writeFile(`${foreign}.retired.json`, JSON.stringify({ version: 1, id: entry.id, hash: 'x', dev: 0, ino: 1 }));
  // A link in the retired folder under this take's own name, standing for a folder that is not a retired copy: it is never followed or removed.
  const outside = path.join(root, 'outside-folder'), linked = path.join(root, '.retired', `${entry.id}-${'1'.repeat(36)}`);
  await fs.mkdir(outside); await fs.writeFile(path.join(outside, 'keep.txt'), 'x'); await fs.symlink(outside, linked, 'junction');
  const remove = fs.rm; let refused = 0;
  fs.rm = async (target, ...rest) => { if (path.dirname(String(target)) === path.join(root, '.retired') && String(target).includes(entry.id) && !refused++) throw new Error('the copy is held'); return remove(target, ...rest); };
  try { await assert.rejects(removeVerifiedJournal(root, entry.id, { raw }), /the copy is held/, 'a failed removal is reported, so it is tried again'); } finally { fs.rm = remove; }
  const left = async () => (await fs.readdir(path.join(root, '.retired'))).filter(name => name.startsWith(entry.id) && !name.endsWith('.retired.json') && name !== path.basename(linked) && name !== path.basename(unproven) && name !== path.basename(malformed) && name !== path.basename(foreign) && !name.endsWith('-aside'));
  assert.equal((await left()).length, 1, 'the failed removal left one retired copy');
  await assert.rejects(fs.stat(writer.dir), { code: 'ENOENT' });
  // A different ordinary folder moved into the retired copy's name, with the original proof still beside it, is not the copy that was retired.
  const [copy] = await left(), place = path.join(root, '.retired', copy), aside = `${place}-aside`;
  await fs.rename(place, aside); await fs.mkdir(place); await fs.writeFile(path.join(place, 'other.txt'), 'x');
  await removeVerifiedJournal(root, entry.id, { raw });
  await fs.access(path.join(place, 'other.txt')); await fs.access(aside);
  await fs.rm(place, { recursive: true }); await fs.rename(aside, place);
  // The same swap landing while the proof is being read: the proof is opened first and the folder is looked at only after it is read.
  const proofFile = `${place}.retired.json`, open = fs.open; let swapped = false;
  fs.open = async (target, ...rest) => { const handle = await open(target, ...rest); if (path.resolve(String(target)) === path.resolve(proofFile) && !swapped) { swapped = true; await fs.rename(place, aside); await fs.mkdir(place); await fs.writeFile(path.join(place, 'other.txt'), 'x'); } return handle; };
  try { await removeVerifiedJournal(root, entry.id, { raw }); } finally { fs.open = open; }
  assert.ok(swapped); await fs.access(path.join(place, 'other.txt')); await fs.access(aside);
  await fs.rm(place, { recursive: true }); await fs.rename(aside, place);
  // A proof whose directory is already gone is cleaned up by the next clean-up.
  const orphan = path.join(root, '.retired', `${entry.id}-${'5'.repeat(36)}.retired.json`);
  await fs.writeFile(orphan, JSON.stringify({ version: 1, id: entry.id, hash: 'x', dev: 0, ino: 1 }));
  await removeVerifiedJournal(root, entry.id, { raw });
  assert.deepEqual(await left(), [], 'the copy is gone');
  await assert.rejects(fs.lstat(orphan), { code: 'ENOENT' });
  await assert.rejects(fs.lstat(proofFile), { code: 'ENOENT' });
  await fs.access(lookalike); await fs.access(other); await fs.access(path.join(outside, 'keep.txt')); await fs.access(path.join(unproven, 'manifest.json')); await fs.access(malformed); await fs.access(foreign);
  assert.ok((await fs.lstat(linked)).isSymbolicLink(), 'the link itself is untouched');
});

test('a failed journal removal during Delete leaves the take whole, and deleting again finishes it and frees the retired copy', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 20, { keepJournal: true }), raw = rawOf(userHome, entry.id), root = path.dirname(raw), extension = await service(t, userHome);
  const remove = fs.rm; let refused = 0;
  fs.rm = async (target, ...rest) => { if (path.dirname(String(target)) === path.join(root, '.retired') && !refused++) throw new Error('the copy is held'); return remove(target, ...rest); };
  try { await assert.rejects(extension.request('delete', 'POST', { id: entry.id, revision: entry.revision }), /the copy is held/); } finally { fs.rm = remove; }
  await fs.access(raw); await assert.rejects(fs.stat(writer.dir), { code: 'ENOENT' });
  assert.equal((await fs.readdir(path.join(root, '.retired'))).filter(name => !name.endsWith('.retired.json')).length, 1, 'the failed removal left one retired copy and the take is still there');
  // A copy retired by an earlier version, whose proof saved the folder's identity as numbers, is still recognized as retired.
  const legacy = path.join(root, '.retired', `${entry.id}-${'6'.repeat(36)}`); await fs.mkdir(legacy); const { dev, ino } = await fs.lstat(legacy);
  await fs.writeFile(`${legacy}.retired.json`, JSON.stringify({ version: 1, id: entry.id, hash: 'x', dev, ino }));
  assert.deepEqual(await extension.request('delete', 'POST', { id: entry.id, revision: entry.revision }), { deleted: entry.id });
  assert.deepEqual(await fs.readdir(path.join(root, '.retired')), [], 'the retry freed the copy');
});

test('a take edited after its digest was read is not certified, even when the edit keeps its size and modification time', { skip: !apiFile }, async t => {
  const dir = await scratch(t), file = path.join(dir, 'take.json'), other = path.join(dir, 'other.json');
  await fs.writeFile(file, 'a'.repeat(4096)); await fs.writeFile(other, 'b'.repeat(4096));
  const before = await fs.stat(file); await fs.utimes(other, before.atime, before.mtime);
  const lstat = fs.lstat; let calls = 0;
  // The second look at the path is the one after the hash: the edit lands between the hash and that look.
  fs.lstat = async (target, ...rest) => { if (path.resolve(String(target)) === path.resolve(file) && ++calls === 2) { await fs.writeFile(file, await fs.readFile(other)); await fs.utimes(file, before.atime, before.mtime); } return lstat(target, ...rest); };
  try { await assert.rejects(pinnedRead(file), /changed while it was read/); } finally { fs.lstat = lstat; }
  assert.equal(calls, 2);
});

test('a still asked for while Delete wins the race is refused, never answered with the pose read from the deleted take', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 20), raw = rawOf(userHome, entry.id), extension = await service(t, userHome);
  await fs.rm(stillPath(raw));
  // The tile's read is done; Delete runs before the tile takes the library lock to publish its still.
  let release, reached; const gate = new Promise(resolve => { release = resolve; }), held = new Promise(resolve => { reached = resolve; }), publish = RecordingLibraries.prototype.publishStill; let once = true;
  RecordingLibraries.prototype.publishStill = async function (work, id) { if (once && id === entry.id) { once = false; reached(); await gate; } return publish.call(this, work, id); };
  try {
    const tile = extension.request('still', 'POST', { id: entry.id }).then(value => ({ value }), error => ({ error }));
    await Promise.race([held, tile.then(() => assert.fail('the tile never reached thumbnail publication'))]);
    assert.deepEqual(await extension.request('delete', 'POST', { id: entry.id, revision: entry.revision }), { deleted: entry.id });
    release();
    const answer = await tile;
    assert.equal(answer.value, undefined, 'no pose is painted for a take that is gone'); assert.ok(answer.error);
  } finally { RecordingLibraries.prototype.publishStill = publish; release(); }
  await assert.rejects(fs.stat(stillPath(raw)), { code: 'ENOENT' });
});

const crowd = () => Array.from({ length: 255 }, (_, k) => hand(k + 1, k % 2 ? 1 : -1, k / 1000));
test('the skeleton route serves every frame of a dense 255-hand take in one read, and refuses only a take with more hands than its limit', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 40, { hands: crowd, every: 2 }), raw = rawOf(userHome, entry.id), size = (await fs.stat(raw)).size;
  const extension = await service(t, userHome); let table;
  const { opens, bytes } = await reading(raw, async () => { table = await extension.request('skeleton', 'POST', { id: entry.id }); });
  assert.equal(table.count, 40, 'every frame'); assert.equal(table.entries, 40 * 255);
  assert.equal(floats(table.joints).length, 40 * 255 * FLOATS);
  assert.equal(opens, 1); assert.ok(bytes <= size + 65536, `${bytes} bytes read of a ${size}-byte file`);
  const exact = await service(t, userHome, { maxTableEntries: 40 * 255 }), under = await service(t, userHome, { maxTableEntries: 40 * 255 - 1 });
  assert.equal((await exact.request('skeleton', 'POST', { id: entry.id })).count, 40, 'a take at the limit is served whole');
  await assert.rejects(under.request('skeleton', 'POST', { id: entry.id }), /more hands than can be shown/, 'one hand over the limit stops the build');
});

test('the skeleton route serves every frame of a sparse take whose other track updates thousands of times, in one read', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), a = track('hands', 'a'), b = track('hands', 'b'), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [a, b] });
  let ordinal = 0;
  writer.enqueue(candidate(event(a, 0, 1, ++ordinal, { type: 'publication', sample: frameAt(1, 0, crowd()) })), ordinal);
  for (let i = 0; i < 2000; i++) { writer.enqueue(candidate(event(b, 10 + i, i + 1, ++ordinal, { type: 'publication', sample: frameAt(i + 1, 10 + i, []) })), ordinal); if (i % 100 === 99) await writer.checkpoint(10 + i); }
  await writer.checkpoint(2100);
  const entry = await writer.finish(2100), raw = rawOf(userHome, entry.id), size = (await fs.stat(raw)).size, extension = await service(t, userHome); let table;
  const { opens, bytes } = await reading(raw, async () => { table = await extension.request('skeleton', 'POST', { id: entry.id }); });
  assert.equal(table.tracks.length, 2); assert.equal(table.count, 2001, 'no frame is dropped'); assert.equal(table.entries, 255);
  assert.equal(floats(table.tracks[0].joints).length, 255 * FLOATS);
  assert.equal(opens, 1); assert.ok(bytes <= size + 65536, `${bytes} bytes read of a ${size}-byte file`);
});

test('a still is never answered for a take that changes while its sidecar is being written or read', async t => {
  const dir = await scratch(t), raw = path.join(dir, `${ID}.json`);
  await fs.writeFile(raw, '{"a":1}');
  const verified = identityOf(await fs.lstat(raw)), move = fs.rename;
  fs.rename = async (from, to, ...rest) => { const done = await move(from, to, ...rest); if (String(to) === stillPath(raw)) await fs.appendFile(raw, ' '); return done; };
  try { await assert.rejects(writeStill(raw, { view: null, hands: null }, verified), TakeChangedError, 'the edit landed during the sidecar write'); } finally { fs.rename = move; }
  const current = identityOf(await fs.lstat(raw));
  await writeStill(raw, { view: null, hands: null }, current);
  assert.ok(await readStill(raw), 'the saved still answers while the take is unchanged');
  const open = fs.open;
  fs.open = async (file, ...rest) => { const handle = await open(file, ...rest); if (String(file) === stillPath(raw)) await fs.appendFile(raw, ' '); return handle; };
  try { assert.equal(await readStill(raw), null, 'the edit landed during the sidecar read'); } finally { fs.open = open; }
});

test('a released journal left by a deleted take goes at panel start; crash-cut, recovered and half-deleted ones stay', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), dirOf = id => path.join(userHome, 'recordings', 'hands', `.partial-${id}`);
  const gone = async (keep, mark) => {
    const made = await save(userHome, 20, { keepJournal: true }), { raw, meta } = new RecordingLibrary(handsPlace(userHome)).paths(made.entry.id);
    if (mark) await mark(made.writer.dir, JSON.parse(await fs.readFile(path.join(made.writer.dir, 'manifest.json'), 'utf8')));
    for (const file of [raw, meta, stillPath(raw)]) if (file !== keep) await fs.rm(file, { force: true });
    return made.entry.id;
  };
  const leftover = await gone(null), recovered = await gone(null, (dir, m) => fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...m, final: { ...m.final, header: { ...m.final.header, stopReason: 'recovered-prefix' } } })));
  const crashed = await gone(null, (dir, m) => fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...m, released: false })));
  const oneFile = await save(userHome, 20, { keepJournal: true }); await fs.rm(new RecordingLibrary(handsPlace(userHome)).paths(oneFile.entry.id).raw);
  await service(t, userHome);
  for (let wait = 0; wait < 100 && await fs.stat(dirOf(leftover)).then(() => true, () => false); wait++) await new Promise(resolve => setTimeout(resolve, 50));
  await assert.rejects(fs.stat(dirOf(leftover)), { code: 'ENOENT' }, 'the leftover is removed');
  for (const id of [recovered, crashed, oneFile.entry.id]) await fs.stat(dirOf(id));
});

/** A take saved by the Recorder's own writer in the binary format, in the panel's own Hands folder. */
async function saveBinary(userHome, count, { hands = usual } = {}) {
  const h = track(), writer = await createBinaryWriter(handsPlace(userHome), { tracks: [h] });
  for (let i = 0; i < count; i++) {
    assert.ok(writer.enqueue(candidate(event(h, i * 10, i + 1, i + 1, { type: 'publication', sample: frameAt(i + 1, i * 10, hands(i)) })), i + 1));
    if (i % 100 === 99) await writer.checkpoint(i * 10);
  }
  return { writer, entry: await writer.finish(count * 10) };
}
const binaryOf = (userHome, id) => path.join(userHome, 'recordings', 'hands', `${id}.xrtake`);

test('a binary take opens reading its file exactly once, whole, and hashes what it read', async t => {
  const userHome = await scratch(t), { entry } = await saveBinary(userHome, 3000), file = binaryOf(userHome, entry.id), size = (await fs.stat(file)).size;
  let reader; const { opens, bytes } = await reading(file, async () => { reader = await openRecording(file, { observe: () => () => {} }); }); t.after(() => reader.close());
  assert.equal(opens, 1); assert.equal(bytes, size, `${bytes} bytes read of a ${size}-byte file`);
  assert.equal(reader.hash, await hashOf(file), 'the hash is of the bytes that were read');
});

test('a saved take that was cut short on disk is refused, not shown as a shorter take', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await saveBinary(userHome, 1500), raw = binaryOf(userHome, entry.id), extension = await service(t, userHome);
  const bytes = await fs.readFile(raw); await fs.writeFile(raw, bytes.subarray(0, bytes.length - 5));
  await assert.rejects(extension.request('skeleton', 'POST', { id: entry.id }), /since it was saved/);
});

test('the viewer routes show a binary take as they show a JSON one: its still, every frame across chunks, In and Out without a reread, and a refusal of a changed file', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await saveBinary(userHome, 1500), raw = binaryOf(userHome, entry.id), extension = await service(t, userHome);
  await fs.access(stillPath(raw));
  let tile; assert.equal((await reading(raw, async () => { tile = await extension.request('still', 'POST', { id: entry.id }); })).opens, 0, 'a tile reads only the saved still');
  assert.equal(tile.frames[0].hands.length, 2, 'the clearest frame holds both hands');
  const table = await extension.request('skeleton', 'POST', { id: entry.id });
  assert.equal(table.count, 1500, 'every frame is in the table, across the chunks'); assert.deepEqual(tile.view, table.view);
  const times = doubles(table.times); assert.ok(times.every((time, i) => i === 0 || time > times[i - 1])); assert.equal(times[1499], 14990);
  assert.equal(floats(table.joints)[1].toFixed(2), '0.00', 'a joint is its recorded y to float32 precision');
  const range = await extension.request('range', 'POST', { id: entry.id, revision: entry.revision, in: 0.2, out: 1.5 });
  await extension.request('rename', 'POST', { id: entry.id, revision: range.revision, name: 'Renamed' });
  assert.equal((await reading(raw, () => extension.request('skeleton', 'POST', { id: entry.id }))).opens, 0, 'an In, Out or name edit does not read the take again');
  // Same length and modification time, one byte of a chunk changed: only the change time tells, and the take is refused.
  const before = await fs.stat(raw), bytes = await fs.readFile(raw); bytes[Math.floor(bytes.length / 2)] ^= 0xff;
  await fs.writeFile(raw, bytes); await fs.utimes(raw, before.atime, before.mtime);
  await assert.rejects(extension.request('skeleton', 'POST', { id: entry.id }), /damaged|checksum|inflate|Malformed|match/);
});

// Intent: XR2-1127 extras, "the Hands viewer receives very large recordings in byte-bounded batches from one verified build over the
// existing request path, keeping float32 and every frame, with ordinary recordings on the fast path".
const arrayBytes = table => (table.tracks ?? [table]).flatMap(own => ['times', 'offsets', 'ids', 'joints'].map(name => Buffer.from(own[name], 'base64')));
/** A take with two hand tracks, the second one updating often, so a part can end inside one array and go on in the next. */
async function twoTracks(userHome) {
  const a = track('hands', 'a'), b = track('hands', 'b'), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [a, b] });
  let ordinal = 0;
  for (let i = 0; i < 60; i++) {
    writer.enqueue(candidate(event(a, i * 10, i + 1, ++ordinal, { type: 'publication', sample: frameAt(i + 1, i * 10, usual(i)) })), ordinal);
    writer.enqueue(candidate(event(b, i * 10 + 5, i + 1, ++ordinal, { type: 'publication', sample: frameAt(i + 1, i * 10 + 5, [hand(3, 1, 2 + i / 100)]) })), ordinal);
    if (i % 20 === 19) await writer.checkpoint(i * 10 + 5);
  }
  await writer.checkpoint(610);
  return writer.finish(610);
}
for (const [name, makeTake] of [['one hand track', async home => (await save(home, 120)).entry], ['two hand tracks', twoTracks]]) {
  test(`a table larger than one batch (${name}) is sent in parts of bounded size from one build, and its bytes are the whole table's, float32 and every frame`, { skip: !apiFile }, async t => {
    const userHome = await scratch(t), entry = await makeTake(userHome), raw = rawOf(userHome, entry.id), LIMIT = 4096;
    const whole = await (await service(t, userHome)).request('skeleton', 'POST', { id: entry.id });
    assert.equal(whole.batched, undefined, 'an ordinary take is answered whole, as before'); assert.equal(typeof (whole.tracks?.[0] ?? whole).joints, 'string');
    const extension = await service(t, userHome, { batchBytes: LIMIT }), expected = Buffer.concat(arrayBytes(whole)); assert.ok(expected.length > 3 * LIMIT, 'the fixture needs several parts');
    const parts = []; let first;
    const { opens } = await reading(raw, async () => {
      first = await extension.request('skeleton', 'POST', { id: entry.id });
      for (let part = 0; part < first.batched.parts; part++) parts.push(await extension.request('skeleton', 'POST', { id: entry.id, build: first.batched.build, part }));
    });
    assert.equal(opens, 1, 'the take is read once for the answer and all its parts');
    assert.equal(first.batched.partBytes, LIMIT); assert.equal(first.batched.parts, Math.ceil(expected.length / LIMIT));
    assert.equal(first.joints, undefined, 'the first answer carries no frames');
    for (const key of ['durationMs', 'count', 'entries', 'view']) assert.deepEqual(first[key], whole[key], key);
    assert.deepEqual((first.tracks ?? [first]).map(own => own.sizes), (whole.tracks ?? [whole]).map(own => ['times', 'offsets', 'ids', 'joints'].map(field => Buffer.from(own[field], 'base64').length)));
    for (const [i, reply] of parts.entries()) { assert.equal(reply.part, i); assert.ok(Buffer.from(reply.data, 'base64').length <= LIMIT, 'no part is larger than the bound'); }
    assert.ok(Buffer.concat(parts.map(reply => Buffer.from(reply.data, 'base64'))).equals(expected), 'the parts laid end to end are the whole table, byte for byte');
    await assert.rejects(extension.request('skeleton', 'POST', { id: entry.id, build: first.batched.build, part: 0 }), /Recording changed/, 'a build is let go after its last part');
  });
}

test('a part of a large table is refused for an unknown, expired or wrong-range build, and when the take changed, never served from another file', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 120), raw = rawOf(userHome, entry.id);
  let clock = 0;
  const extension = await service(t, userHome, { batchBytes: 4096, batchHoldMs: 1000, now: () => clock }), ask = (body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  await assert.rejects(ask({ build: 'no-such-build', part: 0 }), /Recording changed/);
  let first = await ask();
  await assert.rejects(ask({ build: first.batched.build, part: first.batched.parts }), /Unknown part/, 'a part past the last');
  await assert.rejects(ask({ build: first.batched.build, part: 1.5 }), /Unknown part/);
  clock += 1001;
  await assert.rejects(ask({ build: first.batched.build, part: 0 }), /Recording changed/, 'an expired build');
  first = await ask(); assert.equal((await ask({ build: first.batched.build, part: 0 })).part, 0);
  const before = await fs.stat(raw), bytes = await fs.readFile(raw); bytes[Math.floor(bytes.length / 2)] ^= 0xff;
  await fs.writeFile(raw, bytes); await fs.utimes(raw, before.atime, before.mtime);
  await assert.rejects(ask({ build: first.batched.build, part: 1 }), /Recording changed|damaged|checksum|inflate|Malformed|match/, 'a take changed after the answer');
});

test('one large take is held at a time and shared by its viewers, and another waits while it is being served and takes over once it is idle', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, two = (await save(userHome, 130)).entry;
  let clock = 0, reached; const waiting = new Promise(resolve => { reached = resolve; });
  const extension = await service(t, userHome, { batchBytes: 4096, batchIdleMs: 100, now: () => clock, batchWaiting: () => reached() }), ask = (entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const first = await ask(one), again = await ask(one);
  assert.notEqual(again.batched.build, first.batched.build, 'each viewer has a transfer of its own');
  assert.deepEqual(again.sizes, first.sizes, 'of the one table');
  let settled = false; const next = ask(two).then(answer => { settled = true; return answer; });
  await waiting; assert.equal(settled, false, 'at the wait itself, a take being served is not evicted for another');
  assert.equal((await ask(one, { build: first.batched.build, part: 0 })).part, 0, 'and it goes on serving');
  clock += 100; const second = await next;
  assert.notEqual(second.batched.build, first.batched.build);
  await assert.rejects(ask(one, { build: first.batched.build, part: 1 }), /Recording changed/, 'the idle build was let go');
});
test('an ordinary take is answered from its kept whole answer, without encoding its table again', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 40), extension = await service(t, userHome);
  const first = await extension.request('skeleton', 'POST', { id: entry.id }), toString = Buffer.prototype.toString; let encodes = 0;
  Buffer.prototype.toString = function (...args) { if (args[0] === 'base64') encodes++; return toString.apply(this, args); };
  try { assert.deepEqual(await extension.request('skeleton', 'POST', { id: entry.id }), first); } finally { Buffer.prototype.toString = toString; }
  assert.equal(encodes, 0, 'a warm request encodes nothing');
});

test('a viewer that finishes a shared table does not end another viewer\'s transfer of it, and the table is let go with the last', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 120), extension = await service(t, userHome, { batchBytes: 4096 }), ask = (body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const fast = await ask(), slow = await ask();
  for (let part = 0; part < fast.batched.parts; part++) await ask({ build: fast.batched.build, part });
  for (let part = 0; part < slow.batched.parts; part++) assert.equal((await ask({ build: slow.batched.build, part })).part, part, 'the slower viewer goes on');
  await assert.rejects(ask({ build: slow.batched.build, part: 0 }), /Recording changed/, 'the last transfer let the table go');
});

test('while one large take is served and another waits for it, an ordinary take and a new viewer of the served one are answered, and the waiting take is not read again while it waits', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, two = (await save(userHome, 130)).entry, small = (await save(userHome, 2)).entry;
  let reached; const waiting = new Promise(resolve => { reached = resolve; });
  const extension = await service(t, userHome, { batchBytes: 24000, batchWaiting: () => reached() }), ask = (entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const first = await ask(one); assert.ok(first.batched, 'the fixture is large');
  let settled = false; const next = ask(two).then(answer => { settled = true; return answer; });
  await waiting;
  const during = await reading(rawOf(userHome, two.id), async () => {
    const served = await reading(rawOf(userHome, one.id), async () => {
      const viewer = await ask(one), ordinary = await ask(small);
      for (let part = 0; part < viewer.batched.parts; part++) await ask(one, { build: viewer.batched.build, part });
      assert.deepEqual(viewer.sizes, first.sizes); assert.notEqual(viewer.batched.build, first.batched.build); assert.equal(ordinary.batched, undefined, 'an ordinary take is answered whole');
    });
    assert.equal(served.opens, 0, 'the served take is not read again for its new viewer');
  });
  assert.equal(during.opens, 0, 'the waiting take is not read while the ordinary take and the new viewer are answered');
  assert.equal(settled, false, 'and it is still waiting');
  for (let part = 0; part < first.batched.parts; part++) await ask(one, { build: first.batched.build, part });
  assert.ok((await next).batched, 'it takes over once the served one has no transfer left');
});

test('a table an active transfer still serves stays charged to the kept set after another take has pushed it out', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, small = (await save(userHome, 1500, { hands: () => [] })).entry;
  let charged = () => 0; const ask = (extension, entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  let alone = 0; { const probe = await service(t, userHome, { batchBytes: 24000, cacheChars: read => { charged = read; } }); await ask(probe, one); alone = charged(); }
  assert.ok(alone > 0, 'the table is kept');
  const extension = await service(t, userHome, { batchBytes: 24000, frameChars: Math.ceil((await fs.stat(rawOf(userHome, one.id))).size / 3) + 10, cacheChars: read => { charged = read; } });
  const first = await ask(extension, one); assert.equal(charged(), alone);
  await ask(extension, small);
  assert.equal(charged(), alone, 'pushed out of the kept set, the served table still counts');
  for (let part = 0; part < first.batched.parts; part++) await ask(extension, one, { build: first.batched.build, part });
  assert.equal(charged(), 0, 'and stops counting when its last transfer is done');
});

test('a take waiting for the served one is stopped after about one batch of its table and holds nothing, then is built whole once the slot is free', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, two = (await save(userHome, 130)).entry;
  let reached, stopped = 0; const waiting = new Promise(resolve => { reached = resolve; });
  const extension = await service(t, userHome, { batchBytes: 8192, batchWaiting: () => reached(), batchStopped: bytes => { stopped = bytes; } }), ask = (entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const first = await ask(one), size = (await fs.stat(rawOf(userHome, two.id))).size; let next;
  const staged = await reading(rawOf(userHome, two.id), async () => { next = ask(two); await waiting; });
  assert.ok(stopped > 8192 && stopped < 2 * 8192, 'its table was stopped after about one batch');
  assert.ok(staged.bytes < size / 2, 'and its file was not read on to the end after the stop');
  const during = await reading(rawOf(userHome, two.id), async () => { for (let part = 0; part < first.batched.parts - 1; part++) await ask(one, { build: first.batched.build, part }); });
  assert.equal(during.opens, 0, 'and it is not read at all until the served one is let go');
  await ask(one, { build: first.batched.build, part: first.batched.parts - 1 });
  const second = await next; assert.ok(second.batched); assert.equal(second.count, 130);
});

test('a served table that has gone idle is let go before another take grows past one batch, so two never grow together', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, two = (await save(userHome, 130)).entry;
  let clock = 0, holdsPast = -1, waited = false;
  const extension = await service(t, userHome, { batchBytes: 8192, batchIdleMs: 100, now: () => clock, batchPast: count => { holdsPast = count; }, batchWaiting: () => { waited = true; } }), ask = (entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const first = await ask(one); clock += 100;
  const second = await ask(two);
  assert.equal(holdsPast, 0, 'the idle table was gone when the second passed one batch');
  assert.equal(waited, false); assert.equal(second.count, 130);
  await assert.rejects(ask(one, { build: first.batched.build, part: 0 }), /Recording changed/, 'it cannot resume beside the new one');
});

test('two large takes waiting for a served one each give up at most one abandoned probe, however many of them see the slot free together', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, two = (await save(userHome, 130)).entry, three = (await save(userHome, 140)).entry;
  let clock = 0, waits = 0; const stops = new Map(); let both; const ready = new Promise(resolve => { both = resolve; });
  const extension = await service(t, userHome, { batchBytes: 8192, batchIdleMs: 100, now: () => clock, batchWaiting: () => { waits++; }, batchStopped: (bytes, key) => { stops.set(key, (stops.get(key) ?? 0) + 1); if (stops.size >= 2) both(); } }), ask = (entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const first = await ask(one), waitB = ask(two), waitC = ask(three); await ready;
  for (let part = 0; part < first.batched.parts; part++) await ask(one, { build: first.batched.build, part });
  await Promise.race([waitB, waitC]); const seen = waits;
  // The other take has been through its retry and is waiting again; a missing transition fails here instead of hanging.
  for (const until = Date.now() + 10000; waits === seen; await new Promise(resolve => setTimeout(resolve, 10))) assert.ok(Date.now() < until, 'the second take never waited again');
  clock += 100;
  assert.ok((await waitB).batched); assert.ok((await waitC).batched);
  assert.deepEqual([...stops.values()], [1, 1], 'each abandoned one probe, and neither probed again after the other took the slot');
});

test('a viewer that gives its transfer up frees the table at once for the next large take, and other viewers of it are not touched', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), one = (await save(userHome, 120)).entry, two = (await save(userHome, 130)).entry;
  let waited = false; const extension = await service(t, userHome, { batchBytes: 8192, batchWaiting: () => { waited = true; } }), ask = (entry, body = {}) => extension.request('skeleton', 'POST', { id: entry.id, ...body });
  const gone = await ask(one), stays = await ask(one);
  assert.equal((await ask(one, { build: gone.batched.build, release: true })).released, true);
  await assert.rejects(ask(one, { build: gone.batched.build, part: 0 }), /Recording changed/, 'a transfer given up serves no more');
  assert.equal((await ask(one, { build: stays.batched.build, part: 0 })).part, 0, 'the other viewer goes on');
  assert.equal((await ask(one, { build: gone.batched.build, release: true })).released, false, 'giving up twice is harmless');
  assert.equal((await ask(one, { build: stays.batched.build, release: true })).released, true);
  assert.ok((await ask(two)).batched); assert.equal(waited, false, 'the next take did not wait for an idle timer');
});
