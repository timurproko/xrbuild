import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { RecordingLibrary, handsPlace, LIBRARY_LOCK } from '../library.mjs';
import { main as recover } from '../recover.mjs';
import { exitStorage } from './storage-fixtures.mjs';
import { clipLimit, validFrame, validateRecording, rawJSON } from '../format.mjs';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

async function fixture(t) {
  const home = await temporaryDirectory(t, { prefix: 'recorder' }), library = new RecordingLibrary(home);
  return { home, library };
}
const entry = id => ({ version: 1, id, name: 'Example take', duration: 24, in: 0, out: 24, createdUtc: '2026-01-01T00:00:00Z' });
async function seed(library) {
  const id = randomUUID(); await library.ensure(true);
  const frame = { type: 2, version: 2, seq: 4, hostTimeMs: 120, captureTimeMs: 110, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands: [] };
  const doc = validateRecording({ kind: 'xrbuild-hand-session', version: 2, id, source: { owner: 'workspace:example', id: 'native' }, sessionId: 'synthetic', epoch: 'synthetic', frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms', samples: [{ sequence: 1, captureTimeMs: 110, publishTimeMs: 120, frame }] });
  await fs.writeFile(library.paths(id).raw, rawJSON(doc));
  return library.commit(entry(id));
}

test('optional kind summaries are bounded, validated and preserved without migrating old metadata',async t=>{
  const {library}=await fixture(t),old=await seed(library);assert.equal(Object.hasOwn(old,'kinds'),false);
  await library.writeMeta(old.id,{...entry(old.id),kinds:['hands','mouse']},true);let current=await library.entry(old.id);
  current=await library.edit('rename',{...current,name:'Kinds fixture'});current=await library.edit('range',{...current,in:1,out:20});assert.deepEqual(current.kinds,['hands','mouse']);
  for(const kinds of [[],['mouse','mouse'],['foreign'],'mouse',Array(17).fill('mouse')])await assert.rejects(library.writeMeta(old.id,{...entry(old.id),kinds},true),/kind summary/);
  assert.deepEqual((await library.entry(old.id)).kinds,['hands','mouse']);
});

test('library reads are passive and use only the explicit integration home', async t => {
  const { home, library } = await fixture(t);
  assert.deepEqual(await library.list(), []);
  await assert.rejects(fs.stat(library.root), { code: 'ENOENT' });
  assert.equal(library.root, path.join(home, 'recordings'));
  const item = await seed(library); assert.equal((await library.list())[0].id, item.id);
});

test('rename/range are revisioned, non-destructive, trimmed and blank-safe', async t => {
  const { library } = await fixture(t), item = await seed(library), raw = await fs.readFile(library.paths(item.id).raw);
  const renamed = await library.edit('rename', { ...item, name: '  Renamed  ' });
  assert.equal(renamed.name, 'Renamed'); assert.notEqual(renamed.revision, item.revision);
  await assert.rejects(library.edit('rename', { ...item, name: 'stale' }), /changed/);
  const blank = await library.edit('rename', { ...renamed, name: ' ' }); assert.equal(blank.name, 'Renamed');
  const range = await library.edit('range', { ...blank, in: 2, out: 19 }); assert.equal(range.in, 2); assert.equal(range.out, 19);
  await assert.rejects(library.edit('range', { ...range, in: 22, out: 21 }), /metadata/);
  assert.deepEqual(await fs.readFile(library.paths(item.id).raw), raw);
});

test('a range replacement waits for the library reader to close the Windows sidecar', { skip: process.platform !== 'win32' }, async t => {
  const { library } = await fixture(t), item = await seed(library), { meta } = library.paths(item.id);
  const opened = Promise.withResolvers(), release = Promise.withResolvers(), staged = Promise.withResolvers();
  const open = fs.open, rename = fs.rename;
  let replacement;
  t.mock.method(fs, 'open', async (file, flags) => {
    const handle = await open(file, flags);
    if (file === meta && flags === 'r') {
      opened.resolve();
      await release.promise;
    } else if (typeof file === 'string' && file.startsWith(`${meta}.partial-`) && flags === 'wx') {
      const close = handle.close.bind(handle);
      handle.close = async () => { await close(); staged.resolve(); };
    }
    return handle;
  });
  t.mock.method(fs, 'rename', (from, to) => {
    const work = rename(from, to);
    if (to === meta) replacement = work;
    return work;
  });

  const settled = Promise.all([library.entry(item.id), opened.promise.then(() =>
    library.writeMeta(item.id, { ...entry(item.id), in: 2, out: 19 }, true))]);
  try {
    await Promise.race([staged.promise, settled]);
    // Give the writer its turn after closing the staged file. An unfenced rename runs while the real reader is open.
    await setImmediate();
    if (replacement) await Promise.allSettled([replacement]);
  } finally { release.resolve(); }
  await settled;
  const range = await library.entry(item.id);
  assert.deepEqual([range.in, range.out], [2, 19]);
});

test('delete affects only the named revision and cannot delete an active file', async t => {
  const { library } = await fixture(t), a = await seed(library), b = await seed(library);
  library.active = () => a.id; await assert.rejects(library.edit('delete', a), /Finish/);
  library.active = () => null;
  assert.deepEqual(await library.edit('delete', a), { deleted: a.id });
  assert.equal((await library.list()).length, 1); assert.equal((await library.list())[0].id, b.id);
});

test('a confirmed Delete waits for this library’s thumbnail write, then removes the take before answering', async t => {
  const { library } = await fixture(t), thumbnail = await seed(library), target = await seed(library);
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  let publishing = false;
  const locked = library.locked.bind(library);
  t.mock.method(library, 'locked', (work, create, id) => {
    if (id === target.id) assert.equal(publishing, false, 'Delete does not try to take the lock while the thumbnail holds it');
    return locked(work, create, id);
  });
  const still = library.publishStill(async () => {
    publishing = true;
    entered.resolve();
    await release.promise;
  }, thumbnail.id).finally(() => { publishing = false; });
  await entered.promise;
  const deleting = library.edit('delete', target);
  release.resolve();
  const [, result] = await Promise.all([still, deleting]);
  assert.deepEqual(result, { deleted: target.id });
  const files = library.paths(target.id);
  await assert.rejects(fs.stat(files.raw), { code: 'ENOENT' });
  await assert.rejects(fs.stat(files.meta), { code: 'ENOENT' });
  await fs.access(library.paths(thumbnail.id).raw);
});

test('invalid IDs, linked metadata, invalid ranges, overlong names and concurrent locks refuse safely', async t => {
  const { library } = await fixture(t), a = await seed(library);
  assert.throws(() => library.paths('../outside'), /ID/);
  await assert.rejects(library.edit('rename', { ...a, name: 'x'.repeat(101) }), /100/);
  const link = path.join(library.root, 'linked-copy'); await fs.link(library.paths(a.id).meta, link);
  await assert.rejects(library.entry(a.id), /linked/); await fs.unlink(link);
  await fs.writeFile(path.join(library.root, '.library.lock'), 'another writer');
  await assert.rejects(library.edit('delete', a), /busy/);
  assert.equal((await fs.readFile(path.join(library.root, '.library.lock'), 'utf8')), 'another writer');
});

test('independent readers/writers reject stale metadata instead of overwriting newer edits', async t => {
  const { home, library } = await fixture(t), a = await seed(library), peer = new RecordingLibrary(home);
  const next = await peer.edit('rename', { ...a, name: 'Peer' });
  await assert.rejects(library.edit('rename', { ...a, name: 'Old' }), /changed/);
  assert.equal((await library.entry(a.id)).revision, next.revision);
});

test('integration home, projects and model runtime never share recording storage; linked roots refuse', async t => {
  const { home } = await fixture(t), integration = path.join(home, 'integration'), projects = path.join(home, 'projects'), runtime = path.join(home, 'model-runtime');
  await Promise.all([integration, projects, runtime].map(p => fs.mkdir(p)));
  const library = new RecordingLibrary(integration); await seed(library);
  for (const other of [projects, runtime]) await assert.rejects(fs.stat(path.join(other, 'recordings')), { code: 'ENOENT' });
  const linked = path.join(home, 'linked-home'); await fs.symlink(integration, linked, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(new RecordingLibrary(linked).list(), /ordinary directories/);
});

test('oversized metadata is refused before parsing and unrelated files stay byte-identical', async t => {
  const { library } = await fixture(t), item = await seed(library), unrelated = path.join(library.root, 'unrelated.txt');
  await fs.writeFile(unrelated, 'Keep these bytes');
  await fs.writeFile(library.paths(item.id).meta, ' '.repeat(32769));
  await assert.rejects(library.entry(item.id), /too large/);
  assert.equal(await fs.readFile(unrelated, 'utf8'), 'Keep these bytes');
});

test('inventory retries transient publication snapshots but still rejects persistent links', async t => {
  const { library } = await fixture(t), item = await seed(library), link = library.paths(item.id).meta + '.partial-link';
  await fs.link(library.paths(item.id).meta, link);
  const read = library.entry.bind(library); let reads = 0;
  library.entry = async id => {
    reads++;
    try { return await read(id); }
    catch (error) { if (reads === 1) await fs.unlink(link); throw error; }
  };
  assert.equal((await library.list())[0].id, item.id);
  assert.equal(reads, 2, 'the first linked snapshot is rejected, then a fresh valid snapshot succeeds');
  await fs.link(library.paths(item.id).meta, link); reads = 0;
  library.entry = async id => { reads++; return read(id); };
  await assert.rejects(library.list(), /linked/);
  assert.equal(reads, 3, 'persistent invalid storage still refuses after bounded retries');
});

test('inventory restarts after deletion between directory enumeration and entry read', async t => {
  const { library } = await fixture(t), item = await seed(library), files = library.paths(item.id), raw = await fs.readFile(files.raw);
  const read = library.entry.bind(library); let first = true;
  library.entry = async id => { if (first) { first = false; await fs.unlink(files.meta); } return read(id); };
  assert.deepEqual(await library.list(), []);
  assert.deepEqual(await fs.readFile(files.raw), raw, 'passive retry never deletes/promotes an orphan raw file');
});

test('a process exit at either Delete rename does not hide other takes and explicit recovery reconciles only the named take', async t => {
  for (const phase of ['delete-between', 'delete-committed']) {
    const { home, library: flat } = await fixture(t);
    const library = phase === 'delete-between' ? flat : new RecordingLibrary(handsPlace(home));
    const item = await seed(library), other = await seed(library), { raw, meta } = library.paths(item.id);
    const bytes = await fs.readFile(raw), lock = path.join(library.root, LIBRARY_LOCK);
    const args = id => ['--home', home, '--id', id];
    const { stdout: suffix } = await exitStorage(home, phase, item.id);
    assert.match(suffix, /^\.deleting-[0-9a-f-]{36}$/);
    const note = await fs.readFile(lock, 'utf8');
    assert.deepEqual((await library.list()).map(entry => entry.id), [other.id]);
    assert.equal(await fs.readFile(lock, 'utf8'), note, 'inventory leaves the lock alone');
    assert.deepEqual(await fs.readFile(raw + suffix), bytes, 'inventory leaves the staged take alone');
    await assert.rejects(fs.access(raw), { code: 'ENOENT' });
    await assert.rejects(recover(args(other.id)), /recover that recording/);
    if (phase === 'delete-between') {
      await fs.copyFile(library.paths(other.id).raw, raw);
      await assert.rejects(recover(args(item.id)), /conflicting files/);
      assert.deepEqual(await fs.readFile(raw), await fs.readFile(library.paths(other.id).raw));
      await fs.access(meta); await fs.access(lock); await fs.unlink(raw);
      assert.equal((await recover(args(item.id))).id, item.id);
      assert.deepEqual(await fs.readFile(raw), bytes);
      assert.equal((await library.entry(item.id)).revision, item.revision);
    } else {
      assert.deepEqual(await recover(args(item.id)), { id: item.id, deleted: true });
      assert.deepEqual((await library.list()).map(entry => entry.id), [other.id]);
    }
    await assert.rejects(fs.access(lock), { code: 'ENOENT' });
    for (const stage of [raw + suffix, meta + suffix]) await assert.rejects(fs.access(stage), { code: 'ENOENT' });
    assert.equal((await library.edit('rename', { ...other, name: 'Still editable' })).name, 'Still editable');
  }
});

test('raw format preserves readable native evidence and rejects settings authority or malformed data', () => {
  const frame = { type: 2, version: 2, seq: 4, hostTimeMs: 120, captureTimeMs: 110, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands: [] };
  assert.equal(validFrame(frame), true); assert.equal(validFrame({ ...frame, captureTimeMs: Infinity }), false);
  const sample = { sequence: 1, captureTimeMs: 110, publishTimeMs: 120, frame };
  const doc = { kind: 'xrbuild-hand-session', version: 2, id: randomUUID(), source: { owner: 'workspace:example', id: 'native' }, sessionId: 'session', epoch: 'epoch', frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms', samples: [sample] };
  assert.equal(validateRecording(doc), doc);
  const points = Array.from({ length: 21 }, (_, i) => [i / 7, -i / 13, 0.1234567890123456]);
  const hand = { id: 17, handedness: 1, grabbing: true, pinch: [true, false, true, false], keypoints: points, scores: points.map((_, i) => i / 21), pinchPositions: points.slice(0, 4), grabPosition: points[3], palm: points.slice(4, 8) };
  const detailed = { ...frame, capabilities: { pinch: true, grab: true, palm: true }, hands: [hand] };
  assert.equal(validFrame(detailed), true);
  // Intent: raw publications pass a tracker score a little over 1 unchanged (1.0408 is the highest on the Oct 8 2026 rig
  // recording), so the recorder takes the sample; a score of 2 still means a malformed or differently scaled tracker.
  const scored = score => ({ ...detailed, hands: [{ ...hand, scores: hand.scores.map((s, j) => j === 20 ? score : s) }] });
  assert.equal(validFrame(scored(Math.fround(1.0408))), true);
  assert.equal(validFrame(scored(2)), false);
  assert.equal(validFrame({ ...detailed, hands: [{ ...hand, scores: [NaN] }] }), false);
  const complete = { ...doc, samples: [{ ...sample, frame: detailed }, { sequence: 2, captureTimeMs: 111, publishTimeMs: 121, frame: { ...detailed, captureTimeMs: 111, hostTimeMs: 121 } }, { sequence: 3, captureTimeMs: 112, publishTimeMs: 122, frame: { ...frame, captureTimeMs: 112, hostTimeMs: 122 } }] };
  assert.deepEqual(validateRecording(JSON.parse(rawJSON(complete))), complete);
  assert.throws(() => rawJSON({ bad: Infinity }), /finite/);
  const cyclic = {}; cyclic.self = cyclic; assert.throws(() => rawJSON(cyclic), /cyclic/);
  assert.deepEqual(validateRecording(JSON.parse(JSON.stringify(doc))), doc);
  assert.throws(() => validateRecording({ ...doc, profile: {} }), /settings/);
  assert.throws(() => validateRecording({ ...doc, samples: [sample, sample] }), /order/);
});

test('duration limits are integer server limits, not just HTML increments', () => {
  assert.equal(clipLimit(), 120); assert.equal(clipLimit(5), 5); assert.equal(clipLimit(600), 600);
  for (const value of [0, 4, 601, 5.5, '120', null, Infinity, NaN]) assert.throws(() => clipLimit(value), /integer/);
});
