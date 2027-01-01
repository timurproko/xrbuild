// Intent: XR2-979 review findings contain-video-storage and recover-only-abandoned-clips. The video library never writes through a link planted at `recordings` or the video folder, never leaves a stray temporary behind, and a clip whose writer is gone is recovered by one panel only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { VideoStore } from '../src/recordings-video.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
/** A clip begun by `over` (by default a writer that is gone) whose file already holds the fixture's footage. */
const clipOf = async (store: VideoStore, over: object = { owner: 2 ** 22 }) => { const record = await store.begin({ ...entry, ...over }); await fs.copyFile(FIXTURE, store.filePath(record)); return record; };
const entry = { app: 'cube', appName: 'Cube', platform: 'desktop' as const, width: 320, height: 120 };

test('a link at the library base, the recordings folder or the video folder is refused before anything is created through it', async t => {
  const outside = await temporaryDirectory(t, { prefix: 'video-outside' });
  for (const at of ['base', 'recordings', 'recordings/video']) {
    const user = await temporaryDirectory(t, { prefix: 'video-store' });
    if (at.includes('/')) await fs.mkdir(path.join(user, 'recordings'));
    await fs.symlink(outside, path.join(user, at), 'junction');
    await assert.rejects(new VideoStore(at === 'base' ? path.join(user, at) : user).begin(entry), /link/);
    assert.deepEqual(await fs.readdir(outside), []);
  }
});

test('a clip is begun and finished through temporary names of its own, leaving none and touching none that sit beside it', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  const folder = path.join(store.videoRoot, 'cube');
  const planted = [`${record.id}.json.tmp`, `${record.id}.final.json.tmp`];
  for (const name of planted) await fs.writeFile(path.join(folder, name), 'planted');
  await fs.copyFile(FIXTURE, store.filePath(record));
  assert.equal((await store.finish(record, {}))?.state, 'complete');
  assert.deepEqual((await fs.readdir(folder)).filter(name => name.endsWith('.tmp')).sort(), planted.sort());
  for (const name of planted) assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), 'planted');
});

// Intent: XR2-979 plan "the file decides" and review finding recover-only-abandoned-clips. A clip whose writer process (its id
// AND its start time) still runs is never finished by anyone else; one whose writer is gone, or whose id another process was given since, is finished from what its file holds.
test('a clip is left alone while its writer runs, and finished once the writer is gone or its id was reused', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), started = 1_800_000_000_000;
  let startOfWriter: number | null = started;
  const store = new VideoStore(user, async () => startOfWriter);
  const record = await clipOf(store, { owner: process.pid, ownerStart: started });
  await store.recover();
  assert.deepEqual(await store.list(), [], 'the same process, started at the same time, is still writing');
  startOfWriter = started + 60_000;
  await store.recover();
  assert.equal((await store.list())[0]?.state, 'partial', 'the same id with another start time is another process');
  const gone = await clipOf(store);
  await store.recover();
  assert.equal((await store.list()).filter(item => item.state === 'partial').length, 2, 'a writer that is gone is finished too');
});

// Intent: XR2-979 review finding, save defect (b). Two panels ending one clip with different outcomes publish one record, the same for both, and a delete racing the finish leaves nothing behind.
test('two panels ending one clip with different outcomes leave one identical record, and a racing delete leaves nothing', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), first = new VideoStore(user), second = new VideoStore(user);
  const record = await first.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, first.filePath(record));
  const [a, b] = await Promise.all([first.finish(record, { reason: 'The app ended.', dropped: 1 }), second.finish(record, { reason: 'The disk was almost full.', dropped: 5 })]);
  assert.deepEqual(a, b);
  assert.ok(['The app ended.', 'The disk was almost full.'].includes(a?.reason ?? ''));
  assert.deepEqual(await first.list(), [a]);
  assert.deepEqual((await fs.readdir(path.join(first.videoRoot, 'cube'))).sort(), [`${record.id}.final.json`, `${record.id}.json`, `${record.id}.mp4`]);
  const doomed = await first.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, first.filePath(doomed));
  // The delete lands exactly between the outcome being published and the finisher looking again.
  const link = fs.link;
  fs.link = async (...args: Parameters<typeof fs.link>) => { await link(...args); fs.link = link; await first.remove(doomed); };
  try { await first.finish(doomed, {}); } finally { fs.link = link; }
  assert.deepEqual((await first.list()).map(item => item.id), [record.id]);
  assert.deepEqual((await fs.readdir(path.join(first.videoRoot, 'cube'))).filter(name => name.startsWith(doomed.id)), []);
});

// Intent: XR2-979 plan "the file decides": width, length and playable end come from the file; the host's answer adds only the reason and the drop count.
test('a clip is kept from its file whatever the host answered', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, width: 0, height: 0 });
  await fs.copyFile(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4'), store.filePath(record));
  const kept = await store.finish(record, { dropped: 2 });
  assert.deepEqual([kept?.state, kept?.width, kept?.height, kept?.dropped, kept?.playableBytes], ['complete', 320, 120, 2, (await fs.stat(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4'))).size]);
  assert.ok(Math.abs((kept?.durationMs ?? 0) - 2000) <= 100);
});

test('a clip whose file holds no whole fragment is removed', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const empty = await store.begin(entry), whole = await fs.readFile(FIXTURE);
  await fs.writeFile(store.filePath(empty), whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4));
  assert.equal(await store.finish(empty, {}), null);
  assert.deepEqual(await fs.readdir(path.join(store.videoRoot, 'cube')), []);
});

// Intent: XR2-979 review finding own-output-from-first-open. The panel creates the clip's empty file itself, so removing a reservation removes that empty file and the owner token, and never a file that has bytes.
test('removing a reservation removes the empty file it created and leaves one that holds bytes', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const empty = await store.begin(entry), held = await store.begin(entry);
  assert.equal((await fs.stat(store.filePath(empty))).size, 0);
  await fs.writeFile(store.filePath(held), 'someone else');
  await store.removeReservation(empty);
  await store.removeReservation(held);
  assert.deepEqual(await fs.readdir(folder), [`${held.id}.mp4`]);
  assert.equal(await fs.readFile(store.filePath(held), 'utf8'), 'someone else');
});

// Intent: XR2-979 review finding own-output-from-first-open. The clip is the file the panel reserved, not whatever has its name: a file moved away and replaced between reservation, the host's open and finish is neither listed, published nor deleted.
test('a clip whose file was moved and replaced is not published, listed or deleted by name', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await clipOf(store);
  await fs.rename(store.filePath(record), path.join(folder, 'moved.mp4'));
  await fs.copyFile(FIXTURE, store.filePath(record));
  assert.equal(await store.finish(record, {}), null);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual((await fs.readdir(folder)).sort(), [`${record.id}.mp4`, 'moved.mp4'], 'only the reservation is dropped; both files stay');
  assert.equal((await fs.stat(store.filePath(record))).size, (await fs.stat(FIXTURE)).size);
  await store.remove(record);
  assert.equal((await fs.readdir(folder)).includes(`${record.id}.mp4`), true, 'a file that is not the reserved one survives a delete');
});

// Intent: XR2-979 review findings own-output-from-first-open and recover-only-abandoned-clips: one owner rule, the reservation
// sidecar. Interleavings of create, crash, recover, finish and delete each end with the reservation and its outcome gone together or the clip whole, never a lone outcome that revives a deleted clip.
test('create, crash, recover, finish and delete interleave without a stale finisher reviving a clip', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), other = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  // crash after create: a dead host left no media bytes, so recovery removes the reservation and its empty file.
  const crashed = await store.begin({ ...entry, owner: 2 ** 22 });
  await store.recover();
  assert.deepEqual(await fs.readdir(folder), [], 'an empty reserved file of a dead writer is removed');
  // crash with media missing altogether (file removed by hand): the reservation is cleaned, not kept forever.
  const gone = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.rm(store.filePath(gone));
  await store.recover();
  assert.deepEqual(await fs.readdir(folder), []);
  // delete first, then a stale finisher: it must publish nothing.
  const doomed = await clipOf(store);
  await store.remove(doomed);
  assert.equal(await other.finish(doomed, {}), null);
  assert.deepEqual(await fs.readdir(folder), []);
  // finish first, then delete: nothing of the clip stays, outcome included.
  const done = await clipOf(store);
  assert.equal((await other.finish(done, {}))?.state, 'complete');
  await store.remove(done);
  assert.deepEqual(await fs.readdir(folder), []);
  assert.deepEqual(await store.list(), []);
  void crashed;
});
