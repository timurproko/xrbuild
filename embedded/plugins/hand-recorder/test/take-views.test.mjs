// Intent: XR2-1121 part player-reader. A take opens in one pass of its file, the viewer gets every recorded frame from a table
// kept by the file's identity, a tile reads only a small saved still, and a journal folder goes only when it is provably redundant.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { handsPlace } from '../library.mjs';
import { openRecording } from '../input-reader.mjs';
import { PointSampler } from '../framing.mjs';
import { FLOATS, frameTableBuilder } from '../frame-table.mjs';
import { TakeChangedError, identityOf, removeVerifiedJournal, stillPath, writeStill } from '../take-still.mjs';
import { createPanelExtension } from '../server.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header, sample, scratch, ID } from './storage-fixtures.mjs';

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
async function save(userHome, count, { keepJournal = false, hands = usual } = {}) {
  const h = track(), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [h] });
  for (let i = 0; i < count; i++) {
    assert.ok(writer.enqueue(candidate(event(h, i * 10, i + 1, i + 1, { type: 'publication', sample: frameAt(i + 1, i * 10, hands(i)) })), i + 1));
    if (i % 100 === 99) await writer.checkpoint(i * 10);
  }
  await writer.checkpoint(count * 10);
  const move = fs.rename;
  if (keepJournal) fs.rename = async (from, ...rest) => { if (String(from).endsWith('.partial-' + writer.id)) throw new Error('the journal folder is held'); return move(from, ...rest); };
  try { return { writer, entry: await writer.finish(count * 10) }; } finally { fs.rename = move; }
}
async function service(t, userHome) {
  const { temporaryDirectory } = await import(pathToFileURL(createRequire(apiFile).resolve('@xr-build/plugin-api/testing-temp')).href);
  const workspace = await temporaryDirectory(t, { prefix: 'views-workspace' });
  const extension = await createPanelExtension({ version: 1, signal: new AbortController().signal, capabilities: {}, pluginApi: apiFile, workspace, userHome, plugin: { id: 'hand-recorder', meta, sourceRoot: fileURLToPath(new URL('..', import.meta.url)) } });
  t.after(() => extension.close());
  return extension;
}
/** Counts how many times the take's own file is opened, and how many bytes are read from it, while `work` runs. */
async function reading(file, work) {
  const original = fs.open; let opens = 0, bytes = 0;
  fs.open = async (name, ...rest) => {
    const handle = await original(name, ...rest);
    if (path.resolve(String(name)) === path.resolve(file)) {
      opens++; const read = handle.read.bind(handle);
      handle.read = async (...args) => { const result = await read(...args); bytes += result.bytesRead; return result; };
    }
    return handle;
  };
  try { await work(); } finally { fs.open = original; }
  return { opens, bytes };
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
    let reader; const { bytes } = await reading(source, async () => { reader = await openRecording(source); });
    t.after(() => reader.close());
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
test('the frame table keeps a hand track\'s pose through the other track\'s events and composes events at one time', () => {
  const builder = frameTableBuilder(), a = builder.observe(track('hands', 'a')), b = builder.observe(track('hands', 'b'));
  const publication = (trackId, offsetMs, clipSequence, hands) => ({ trackId, offsetMs, clipSequence, data: { type: 'publication', sample: frameAt(clipSequence, offsetMs, hands) } });
  // The open's pass shows track a whole, then track b whole, whatever their times.
  for (const e of [publication('a', 0, 1, [hand(1, -1, 0)]), publication('a', 10, 3, [hand(1, -1, 0.1)]), publication('a', 20, 5, [hand(1, -1, 0.2)])]) a(e);
  for (const e of [publication('b', 10, 2, [hand(1, 1, 5)]), publication('b', 30, 6, [])]) b(e);
  const table = builder.result(30), x = (frame, at) => table.joints[table.refs[table.offsets[frame] + at] * FLOATS];
  assert.equal(table.entries, 4, 'a hand recorded once is stored once, however many frames show it');
  assert.deepEqual(Array.from(table.times), [0, 10, 10, 20, 30], 'every event of either track is a frame, in clip order');
  assert.deepEqual(Array.from(table.offsets), [0, 1, 3, 5, 7, 8]);
  assert.deepEqual(Array.from(table.ids), [0, 0, 0, 1], 'track a\'s three hands, then track b\'s one');
  assert.deepEqual(Array.from(table.refs), [0, 0, 3, 1, 3, 2, 3, 2], 'each frame lists the entries it shows');
  assert.equal(x(1, 0), Math.fround(0), 'frame 1, track b\'s event: track a still shows its 0 ms pose'); assert.equal(x(1, 1), Math.fround(5));
  assert.equal(x(2, 0), Math.fround(0.1), 'frame 2, track a\'s event at the same time, composes with track b\'s'); assert.equal(x(2, 1), Math.fround(5));
  assert.equal(x(3, 0), Math.fround(0.2)); assert.equal(x(3, 1), Math.fround(5), 'track b\'s hand stays while track a moves');
  assert.equal(table.offsets[5] - table.offsets[4], 1, 'an event that lists no hand clears that track\'s hand only'); assert.equal(x(4, 0), Math.fround(0.2));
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
  const { entry } = await save(userHome, 4, { hands: crowd }), raw = rawOf(userHome, entry.id), extension = await service(t, userHome);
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
    const asked = extension.request('skeleton', 'POST', { id: entry.id }); tile = extension.request('still', 'POST', { id: entry.id });
    table = await asked; tile = await tile;
  });
  assert.equal(table.count, 300); assert.equal(tile.poster, 0);
  assert.equal(opens, 1, 'one open serves the table and the still');
  assert.ok(bytes <= size + 65536, `${bytes} bytes read of a ${size}-byte file: one pass`);
  await fs.access(stillPath(raw));
});

test('a still is not published for a file that was replaced by another with the same size and time, and one read at save is stamped with the file as published', async t => {
  const dir = await scratch(t), raw = path.join(dir, `${ID}.json`);
  await fs.writeFile(raw, '{"a":1}');
  const verified = identityOf(await fs.lstat(raw)), other = path.join(dir, 'other.json');
  await fs.writeFile(other, '{"a":2}'); await fs.utimes(other, (await fs.stat(raw)).atime, (await fs.stat(raw)).mtime);
  await fs.rm(raw); await fs.rename(other, raw);
  await assert.rejects(writeStill(raw, { view: null, hands: null }, verified), TakeChangedError);
  assert.deepEqual(await fs.readdir(dir), [`${ID}.json`], 'a different file number is a different take');
  const now = identityOf(await fs.lstat(raw));
  await writeStill(raw, { view: null, hands: null }, { ...now, ctimeMs: now.ctimeMs - 5 }, work => work(), { relinked: true });
  assert.deepEqual(JSON.parse(await fs.readFile(stillPath(raw), 'utf8')).identity, now, 'a relinked file\'s still carries the identity found at publication');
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

test('a 255-hand frame and thousands of empty updates from another track cost the hands once and four bytes per hand per frame', () => {
  const builder = frameTableBuilder(), a = builder.observe(track('hands', 'a')), b = builder.observe(track('hands', 'b'));
  const publication = (trackId, offsetMs, clipSequence, hands) => ({ trackId, offsetMs, clipSequence, data: { type: 'publication', sample: frameAt(clipSequence, offsetMs, hands) } });
  a(publication('a', 0, 1, Array.from({ length: 255 }, (_, i) => hand(i + 1, i % 2 ? 1 : -1, i / 1000))));
  for (let i = 0; i < 2000; i++) b(publication('b', 10 + i, i + 2, []));
  const planned = builder.plan().bytes, table = builder.result(3000);
  assert.equal(table.entries, 255); assert.equal(table.joints.length, 255 * FLOATS, 'the joints of each recorded hand are held once');
  assert.equal(table.count, 2001); assert.equal(table.refs.length, 255 * 2001, 'each frame lists the 255 hands it shows');
  const held = table.times.byteLength + table.offsets.byteLength + table.refs.byteLength + table.ids.byteLength + table.joints.byteLength;
  assert.equal(planned, held, 'the bytes reported before allocating are the bytes allocated');
  assert.ok(held < 4_000_000, `${held} bytes, where copying each hand into each frame would take ${2001 * 255 * FLOATS * 4}`);
});
