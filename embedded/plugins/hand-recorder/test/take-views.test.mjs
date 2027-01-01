// Intent: XR2-1121 part player-reader. A take opens in one pass of its file, the viewer gets every recorded frame from a table
// kept by the file's identity, a tile reads only a small saved still, and the journal folder goes once the take is verified.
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
import { framingOf, readFrameTable } from '../frame-table.mjs';
import { removeVerifiedJournal, stillPath } from '../take-still.mjs';
import { createPanelExtension } from '../server.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header, scratch } from './storage-fixtures.mjs';

const apiFile = process.env.XRB_PLUGIN_API;
const meta = JSON.parse(await fs.readFile(new URL('../xrb-plugin.json', import.meta.url), 'utf8'));
const vec = (x = 0, y = 0, z = 0) => [x, y, z];
const hand = (id, handedness, shift) => ({ id, handedness, grabbing: false, pinch: [false, false, false, false], keypoints: Array.from({ length: 21 }, (_, j) => vec(shift + j / 100, j / 50, 0.3)), scores: Array(21).fill(0.9), pinchPositions: Array(4).fill(vec()), grabPosition: vec(), palm: Array(4).fill(vec()) });
const frameAt = (seq, offset, hands) => ({ sequence: seq, captureTimeMs: 1000 + offset, publishTimeMs: 1000 + offset, frame: { type: 2, version: 2, seq, captureTimeMs: 1000 + offset, hostTimeMs: 1000 + offset, trackingHz: 60, capabilities: { pinch: true, grab: true, palm: true }, hands } });
const candidate = e => { const { clipSequence, ...rest } = e; return rest; };
const hashOf = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');

/** A take saved by the Recorder's own writer: `count` frames 10 ms apart, a left hand always and a right hand on odd frames. */
async function save(userHome, count, { keepJournal = false } = {}) {
  const h = track(), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [h] });
  for (let i = 0; i < count; i++) {
    const hands = [hand(1, -1, 0), ...(i % 2 ? [hand(2, 1, 1)] : [])];
    assert.ok(writer.enqueue(candidate(event(h, i * 10, i + 1, i + 1, { type: 'publication', sample: frameAt(i + 1, i * 10, hands) })), i + 1));
  }
  await writer.checkpoint(count * 10);
  const remove = fs.rm;
  if (keepJournal) fs.rm = async () => {};
  try { return { writer, entry: await writer.finish(count * 10) }; } finally { fs.rm = remove; }
}
async function service(t, userHome) {
  const { temporaryDirectory } = await import(pathToFileURL(createRequire(apiFile).resolve('@xr-build/plugin-api/testing-temp')).href);
  const workspace = await temporaryDirectory(t, { prefix: 'views-workspace' });
  const extension = await createPanelExtension({ version: 1, signal: new AbortController().signal, capabilities: {}, pluginApi: apiFile, workspace, userHome, plugin: { id: 'hand-recorder', meta, sourceRoot: fileURLToPath(new URL('..', import.meta.url)) } });
  t.after(() => extension.close());
  return extension;
}
/** Counts how many times the take's own file is opened while `work` runs. */
async function opens(file, work) {
  const original = fs.open; let count = 0;
  fs.open = async (name, ...rest) => { if (path.resolve(String(name)) === path.resolve(file)) count++; return original(name, ...rest); };
  try { await work(); } finally { fs.open = original; }
  return count;
}
const floats = base64 => new Float32Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer);
const doubles = base64 => new Float64Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer);

test('a take whose header comes after its tracks opens with the same hash and events as the usual order', async t => {
  const h = track(), events = [event(h, 0, 1), event(h, 100, 2)], dir = await scratch(t), fields = header(), { kind, version, id, ...rest } = fields;
  const usual = path.join(dir, 'usual.json'), late = path.join(dir, 'late.json');
  await fs.writeFile(usual, rawJSON({ ...fields, tracks: [{ ...h, events }] }));
  await fs.writeFile(late, rawJSON({ tracks: [{ events, ...h }], kind, version, id, ...rest }));
  for (const file of [usual, late]) {
    const reader = await openRecording(file); t.after(() => reader.close());
    assert.equal(reader.hash, await hashOf(file), 'the hash is the digest of the file bytes');
    assert.equal(reader.stats.events, 2); assert.equal(reader.header.durationMs, 1000);
    const seen = []; for await (const e of reader.events()) seen.push(e.clipSequence);
    assert.deepEqual(seen, [1, 2]);
  }
});

test('the frame table keeps every recorded frame, with a hand that is absent from a frame as NaN', async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 120);
  const reader = await openRecording(path.join(userHome, 'recordings', 'hands', `${entry.id}.json`)); t.after(() => reader.close());
  const table = await readFrameTable(reader);
  assert.equal(table.count, 120, 'no frame is dropped');
  assert.deepEqual(table.slots, ['left', 'right']);
  assert.equal(table.times[119], 1190);
  const at = (frame, slot, joint, axis) => table.joints[((frame * 2 + slot) * 21 + joint) * 3 + axis];
  assert.ok(Math.abs(at(0, 0, 5, 1) - 5 / 50) < 1e-6, 'a joint is its recorded y to float32 precision');
  assert.ok(Number.isNaN(at(0, 1, 0, 0)), 'the right hand is absent from frame 0');
  assert.ok(Math.abs(at(1, 1, 0, 0) - 1) < 1e-6);
});

test('the framing covers the take and ignores one glitched joint, and is null without a hand', () => {
  const count = 1000, joints = new Float32Array(count * 63).fill(NaN);
  for (let f = 0; f < count; f++) { joints[f * 63] = f / count; joints[f * 63 + 1] = 0.5 * f / count; }
  joints[0] = 1000;
  const framing = framingOf({ joints });
  assert.ok(framing.size > 1 && framing.size < 1.5, `size ${framing.size}`);
  assert.equal(framingOf({ joints: new Float32Array(63).fill(NaN) }), null);
});

test('the skeleton route sends every frame and is read once for repeated, concurrent and edit requests', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 200), raw = path.join(userHome, 'recordings', 'hands', `${entry.id}.json`);
  const extension = await service(t, userHome);
  const both = [];
  assert.equal(await opens(raw, async () => { both.push(...await Promise.all([extension.request('skeleton', 'POST', { id: entry.id }), extension.request('skeleton', 'POST', { id: entry.id })])); }), 1, 'concurrent requests share one read');
  assert.equal(both[0].count, 200); assert.equal(doubles(both[0].times).length, 200); assert.equal(floats(both[0].joints).length, 200 * 2 * 63);
  assert.deepEqual(both[1], both[0]);
  const range = await extension.request('range', 'POST', { id: entry.id, revision: entry.revision, in: 0.2, out: 1.5 });
  await extension.request('rename', 'POST', { id: entry.id, revision: range.revision, name: 'Renamed' });
  assert.equal(await opens(raw, () => extension.request('skeleton', 'POST', { id: entry.id })), 0, 'an In, Out or name edit does not read the take again');
  const later = new Date(Date.now() + 60000); await fs.utimes(raw, later, later);
  assert.equal(await opens(raw, () => extension.request('skeleton', 'POST', { id: entry.id })), 1, 'a changed file is read afresh, never answered from the old table');
});

test('a tile reads a still saved at save time, and an older take is read once to make its still', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry } = await save(userHome, 60), raw = path.join(userHome, 'recordings', 'hands', `${entry.id}.json`);
  const extension = await service(t, userHome), file = stillPath(raw);
  await fs.access(file);
  let answer;
  assert.equal(await opens(raw, async () => { answer = await extension.request('still', 'POST', { id: entry.id }); }), 0, 'a tile never reads the take');
  assert.equal(answer.poster, 0); assert.equal(answer.frames[0].hands[0].k.length, 21); assert.ok(answer.bones.length > 0);
  const table = await extension.request('skeleton', 'POST', { id: entry.id });
  assert.deepEqual(answer.view, table.view, 'the still carries the framing the whole take is drawn in');
  assert.ok(answer.view.size > 0);
  for (const damage of ['missing', 'damaged']) {
    if (damage === 'missing') await fs.rm(file); else await fs.writeFile(file, '{"version":1,"size":1');
    assert.equal(await opens(raw, async () => { answer = await extension.request('still', 'POST', { id: entry.id }); }), 1, `${damage}: read once to rebuild`);
    assert.equal(answer.poster, 0);
    assert.equal(await opens(raw, () => extension.request('still', 'POST', { id: entry.id })), 0, `${damage}: later tiles read only the still`);
  }
});

test('the journal folder goes when a take is published and verified, and for an older take when its tile is first shown', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), root = path.join(userHome, 'recordings', 'hands');
  const fresh = await save(userHome, 30);
  await assert.rejects(fs.stat(fresh.writer.dir), { code: 'ENOENT' });
  const older = await save(userHome, 30, { keepJournal: true }), raw = path.join(root, `${older.entry.id}.json`);
  await fs.stat(older.writer.dir); await fs.rm(stillPath(raw));
  const before = await fs.readFile(raw), extension = await service(t, userHome);
  await extension.request('still', 'POST', { id: older.entry.id });
  await assert.rejects(fs.stat(older.writer.dir), { code: 'ENOENT' });
  assert.deepEqual(await fs.readFile(raw), before, 'the take itself is never changed');
});

test('a journal that is not released, or whose hash is not the take\'s, is left for recovery', async t => {
  const userHome = await scratch(t), h = track(), writer = await createCaptureWriter(handsPlace(userHome), { tracks: [h] });
  const root = path.join(userHome, 'recordings', 'hands');
  writer.enqueue(candidate(event(h)), 1); await writer.checkpoint(100);
  assert.equal(await removeVerifiedJournal(root, writer.id, 'a'.repeat(64)), false, 'a live capture keeps its journal');
  await writer.abandon();
  assert.equal(await removeVerifiedJournal(root, writer.id, 'a'.repeat(64)), false, 'a take that never published keeps its journal');
  await fs.stat(writer.dir);
});

test('Delete removes the take, its still and its journal folder', { skip: !apiFile }, async t => {
  const userHome = await scratch(t), { entry, writer } = await save(userHome, 30, { keepJournal: true }), root = path.join(userHome, 'recordings', 'hands');
  const extension = await service(t, userHome);
  assert.deepEqual(await extension.request('delete', 'POST', { id: entry.id, revision: entry.revision }), { deleted: entry.id });
  assert.deepEqual((await fs.readdir(root)).filter(name => name.includes(entry.id)), []);
  await assert.rejects(fs.stat(writer.dir), { code: 'ENOENT' });
});
