// Intent: XR2-979 review findings contain-video-storage and recover-only-abandoned-clips. The video library never writes
// through a link planted at `recordings` or the video folder, never leaves a stray temporary behind, and a clip whose writer
// is gone is recovered by one panel only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { VideoStore } from '../src/recordings-video.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const entry = { app: 'cube', appName: 'Cube', platform: 'desktop' as const, layout: 'single' as const, width: 320, height: 120 };

test('a link at the library base, the recordings folder or the video folder is refused before anything is created through it, and so is one at the export folder', async t => {
  const outside = await temporaryDirectory(t, { prefix: 'video-outside' });
  for (const at of ['base', 'recordings', 'recordings/video']) {
    const user = await temporaryDirectory(t, { prefix: 'video-store' });
    if (at.includes('/')) await fs.mkdir(path.join(user, 'recordings'));
    await fs.symlink(outside, path.join(user, at), 'junction');
    await assert.rejects(new VideoStore(at === 'base' ? path.join(user, at) : user).begin(entry), /link/);
    assert.deepEqual(await fs.readdir(outside), []);
  }
  const user = await temporaryDirectory(t, { prefix: 'video-store' });
  await fs.mkdir(path.join(user, 'recordings'));
  await fs.symlink(outside, path.join(user, 'recordings', '.export'), 'junction');
  await assert.rejects(new VideoStore(user).exportPath(), /link/);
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
// AND its start time) still runs is never finished by anyone else; one whose writer is gone, or whose id another process was
// given since, is finished from what its file holds.
test('a clip is left alone while its writer runs, and finished once the writer is gone or its id was reused', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), started = 1_800_000_000_000;
  let startOfWriter: number | null = started;
  const store = new VideoStore(user, async () => startOfWriter);
  const record = await store.begin({ ...entry, owner: process.pid, ownerStart: started });
  await fs.copyFile(FIXTURE, store.filePath(record));
  await store.recover();
  assert.deepEqual(await store.list(), [], 'the same process, started at the same time, is still writing');
  startOfWriter = started + 60_000;
  await store.recover();
  assert.equal((await store.list())[0]?.state, 'partial', 'the same id with another start time is another process');
  const gone = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(gone));
  await store.recover();
  assert.equal((await store.list()).filter(item => item.state === 'partial').length, 2, 'a writer that is gone is finished too');
});

// Intent: XR2-979 review finding, save defect (b). Two panels ending one clip with different outcomes publish one record, the same
// for both, and a delete racing the finish leaves nothing behind.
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

// Intent: XR2-979 plan "the file decides": width, length, layout and playable end come from the file; the host's answer adds
// only the reason and the drop count.
test('a clip is kept from its file whatever the host answered, and the layout is read from its header', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, width: 0, height: 0 });
  await fs.copyFile(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-tagged.mp4'), store.filePath(record));
  const kept = await store.finish(record, { dropped: 2 });
  assert.deepEqual([kept?.state, kept?.layout, kept?.width, kept?.height, kept?.dropped, kept?.playableBytes], ['complete', 'sbs', 320, 120, 2, (await fs.stat(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-tagged.mp4'))).size]);
  assert.ok(Math.abs((kept?.durationMs ?? 0) - 2000) <= 100);
});

test('a clip whose file holds no whole fragment is removed', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const empty = await store.begin(entry), whole = await fs.readFile(FIXTURE);
  await fs.writeFile(store.filePath(empty), whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4));
  assert.equal(await store.finish(empty, {}), null);
  assert.deepEqual(await fs.readdir(path.join(store.videoRoot, 'cube')), []);
});

// Intent: XR2-979 review finding own-output-from-first-open. The panel creates the clip's empty file itself, so removing a
// reservation removes that empty file and the owner token, and never a file that has bytes.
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

// Intent: XR2-979 review finding own-output-from-first-open. The clip is the file the panel reserved, not whatever has its name:
// a file moved away and replaced between reservation, the host's open and finish is neither listed, published nor deleted.
test('a clip whose file was moved and replaced is not published, listed or deleted by name', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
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
// sidecar. Interleavings of create, crash, recover, finish and delete each end with the reservation and its outcome gone together or
// the clip whole, never a lone outcome that revives a deleted clip.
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
  const doomed = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(doomed));
  await store.remove(doomed);
  assert.equal(await other.finish(doomed, {}), null);
  assert.deepEqual(await fs.readdir(folder), []);
  // finish first, then delete: nothing of the clip stays, outcome included.
  const done = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(done));
  assert.equal((await other.finish(done, {}))?.state, 'complete');
  await store.remove(done);
  assert.deepEqual(await fs.readdir(folder), []);
  assert.deepEqual(await store.list(), []);
  void crashed;
});

// Intent: review finding contain-video-storage. A staged export lives in a private folder reserved before anything is written,
// release and reading trust only that folder, and a cached app folder is checked again on every read.
test('release removes only a folder this store staged', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const staged = await store.exportPath();
  await fs.writeFile(staged, 'eye');
  assert.equal(await store.stagedFile(staged), staged);
  const outside = path.join(user, 'precious.mp4');
  await fs.writeFile(outside, 'keep');
  await store.releaseExport(outside);
  await store.releaseExport(path.join(store.exportRoot, 'eye.mp4'));
  await store.releaseExport(path.join(path.dirname(staged), '..', 'eye.mp4'));
  assert.equal(await fs.readFile(outside, 'utf8'), 'keep');
  assert.equal(await fs.stat(staged).then(() => true, () => false), true, 'nothing outside a staging folder removed it');
  const second = await store.exportPath();
  assert.notEqual(path.dirname(second), path.dirname(staged), 'each export has a folder of its own');
  await store.releaseExport(staged);
  await store.releaseExport(second);
  assert.deepEqual(await fs.readdir(store.exportRoot), []);
});
// Intent: review finding contain-video-storage. A folder under the staging root that this store did not lease (a planted
// one) and a staging root reached through a link are neither read nor removed.
test('a staging folder with no lease of this store is neither read nor removed, and a linked staging root is refused', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const mine = await store.exportPath();
  const planted = path.join(store.exportRoot, '00000000-0000-4000-8000-000000000000');
  await fs.mkdir(planted);
  await fs.writeFile(path.join(planted, 'eye.mp4'), 'theirs');
  await assert.rejects(store.stagedFile(path.join(planted, 'eye.mp4')));
  await store.releaseExport(path.join(planted, 'eye.mp4'));
  assert.equal(await fs.readFile(path.join(planted, 'eye.mp4'), 'utf8'), 'theirs');
  await fs.writeFile(path.join(path.dirname(mine), 'lease'), 'someone else');
  await fs.writeFile(mine, 'eye');
  await assert.rejects(store.stagedFile(mine), 'a replaced lease is not this store\'s');
  await store.releaseExport(mine);
  assert.equal(await fs.readFile(mine, 'utf8'), 'eye');
  const elsewhere = path.join(user, 'elsewhere');
  await fs.mkdir(elsewhere);
  await fs.rename(store.exportRoot, path.join(user, 'moved'));
  await fs.symlink(elsewhere, store.exportRoot, 'junction');
  await assert.rejects(store.stagedFile(mine));
});

// Intent: review finding build-approved-station-comparison. The frames the host left out are kept on the clip's record, so the
// Debug Tests comparison reads a real count.
test('a finished clip keeps the frames the host dropped', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin(entry);
  await fs.copyFile(FIXTURE, store.filePath(record));
  assert.equal((await store.finish(record, { dropped: 3 }))?.dropped, 3);
  assert.equal((await store.list())[0]?.dropped, 3);
});

test('a clip found through the cache is refused once its folder became a link', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin(entry);
  await fs.copyFile(FIXTURE, store.filePath(record));
  const done = await store.finish(record, {});
  assert.equal((await store.find(record.id))?.id, done?.id);
  const folder = path.join(store.videoRoot, 'cube'), moved = path.join(user, 'moved');
  await fs.rename(folder, moved);
  const linked = await fs.symlink(moved, folder, 'junction').then(() => true, () => false);
  if (!linked) return;
  assert.equal(await store.find(record.id), null, 'a cached folder that is now a link is not read through');
});

// Intent: the first mate's ownership brief (XR2-1065's gaps): a file is the clip only by the identity it was reserved with, an outcome
// counts only beside the reservation that issued its token, and a record from before either existed is kept and hidden.
test('the reserved file is held by its identity until the clip ends, and the record names it', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  const stats = await fs.stat(store.filePath(record), { bigint: true });
  assert.equal(record.fileId, `${stats.dev}:${stats.ino}`);
  assert.match(record.token ?? '', /^[0-9a-f-]{36}$/);
  await fs.copyFile(FIXTURE, store.filePath(record));
  assert.equal((await store.finish(record, {}))?.state, 'complete');
  await assert.rejects(store.openClip({ ...record, fileId: '1:2' }), { code: 'NOTCLIP' });
});

test('an outcome that is not beside its own reservation is taken back, and one that cannot be checked is kept but never announced', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  const done = { ...record, state: 'complete' as const, durationMs: 1000, width: 320, height: 120 };
  assert.equal(await (store as any).publish({ ...done, token: 'someone-elses' }), null, 'an outcome of another token is not a success');
  assert.equal((await fs.readdir(folder)).includes(`${record.id}.final.json`), false, 'and it is taken back');
  assert.deepEqual(await store.list(), []);
  // The reservation is replaced by a folder: it cannot be read, so the outcome is neither announced nor taken back.
  await fs.rm(path.join(folder, `${record.id}.json`));
  await fs.mkdir(path.join(folder, `${record.id}.json`));
  assert.equal(await (store as any).publish(done), null);
  assert.equal((await fs.readdir(folder)).includes(`${record.id}.final.json`), true);
  assert.deepEqual(await store.list(), []);
});

test('a record without a file identity or token is kept and hidden, and no path changes it', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  const { fileId, token, ...old } = record;
  assert.ok(fileId && token);
  await fs.writeFile(path.join(folder, `${record.id}.json`), JSON.stringify(old));
  assert.equal(await store.finish(old as never, {}), null);
  await store.recover();
  assert.deepEqual(await store.list(), []);
  assert.deepEqual((await fs.readdir(folder)).sort(), [`${record.id}.json`, `${record.id}.mp4`]);
  assert.equal((await fs.stat(store.filePath(record))).size, (await fs.stat(FIXTURE)).size);
});

// Intent: XR2-1065 findings own-output-from-first-open and recover-only-abandoned-clips at 740ce6c.
test('a reservation that cannot be written leaves no pin and no file, and a clip whose media moved before its outcome stands is not announced', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const write = (store as any).write;
  (store as any).write = async () => { throw new Error('disk full'); };
  await assert.rejects(store.begin(entry), /disk full/);
  assert.equal((store as any).pins.size, 0, 'the pin is released');
  assert.deepEqual(await fs.readdir(folder), [], 'and the empty file it made is removed');
  (store as any).write = write;
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  const done = { ...record, state: 'complete' as const, durationMs: 1000, width: 320, height: 120 };
  await fs.rename(store.filePath(record), path.join(folder, 'moved.mp4'));
  assert.equal(await (store as any).publish(done), null, 'the media is no longer the reserved file');
  assert.equal((await fs.readdir(folder)).includes(`${record.id}.final.json`), false, 'so its outcome is taken back');
});

test('a delete that cannot tell or open the media changes nothing, and one that finds another file removes only the metadata', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.rm(store.filePath(record));
  await fs.mkdir(store.filePath(record));
  await assert.rejects(store.remove(record));
  assert.deepEqual((await fs.readdir(folder)).sort(), [`${record.id}.json`, `${record.id}.mp4`], 'an unreadable media leaves the media and the reservation');
  await fs.rmdir(store.filePath(record));
  await fs.writeFile(store.filePath(record), 'someone else');
  await store.remove(record);
  assert.deepEqual(await fs.readdir(folder), [`${record.id}.mp4`], 'another file at the name is left alone');
  assert.equal(await fs.readFile(store.filePath(record), 'utf8'), 'someone else');
});

// Intent: XR2-1065 finding recover-only-abandoned-clips at aa34e26: a failure after the media was moved aside is uncertainty, so the clip and both its records stay and Delete does not succeed.
test('a delete that cannot check the moved media, or cannot put it back, keeps the clip, its records and the media', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  const done = await store.finish(record, {});
  assert.equal(done?.state, 'complete');
  const before = (await fs.readdir(folder)).sort(), handleId = (store as any).handleId;
  (store as any).handleId = async () => { throw Object.assign(new Error('sharing violation'), { code: 'EBUSY' }); };
  await assert.rejects(store.remove(done!), /sharing violation/);
  assert.deepEqual((await fs.readdir(folder)).sort(), before, 'the media is back under its name and both records remain');
  (store as any).handleId = handleId;
  assert.equal((await store.list()).length, 1, 'and the clip is still listed');
  // Nothing after the move is the original's absence: a file that vanished from under the check and a handle that fails to close both keep the clip.
  const bytes = await fs.readFile(store.filePath(done!));
  (store as any).handleId = async () => { throw Object.assign(new Error('gone'), { code: 'ENOENT' }); };
  await assert.rejects(store.remove(done!), /could not be checked/);
  (store as any).handleId = handleId;
  const openClip = store.openClip.bind(store);
  (store as any).openClip = async (...args: Parameters<VideoStore['openClip']>) => {
    const handle = await openClip(...args), close = handle.close.bind(handle);
    handle.close = async () => { await close(); throw Object.assign(new Error('close failed'), { code: 'EIO' }); };
    return handle;
  };
  await assert.rejects(store.remove(done!), /close failed/);
  (store as any).openClip = openClip;
  assert.deepEqual((await fs.readdir(folder)).sort(), before, 'both records and the media remain after either failure');
  assert.deepEqual(await fs.readFile(store.filePath(done!)), bytes, 'the media is byte for byte what it was');
  (store as any).handleId = async () => { throw Object.assign(new Error('sharing violation'), { code: 'EBUSY' }); };
  const link = fs.link;
  fs.link = async () => { throw new Error('no link'); };
  try { await assert.rejects(store.remove(done!), /could not be put back/); } finally { fs.link = link; }
  assert.equal((await fs.readdir(folder)).filter(name => name.endsWith('.json')).length, 2, 'both records remain when the media could not be put back');
  assert.equal((await fs.readdir(folder)).some(name => name.endsWith('.del')), true, 'the media is kept under its new name');
});

test('an outcome left without its reservation by a finisher that died after linking is cleared, and a finisher of a replaced id ends nothing', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user), folder = path.join(store.videoRoot, 'cube');
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  assert.equal(await store.finish({ ...record, token: 'another-clips-token' }, {}), null, 'a stale finisher is no finisher of this clip');
  await store.remove(record);
  await fs.writeFile(path.join(folder, `${record.id}.final.json`), JSON.stringify(record));
  assert.deepEqual(await store.list(), []);
  assert.equal((await fs.readdir(folder)).includes(`${record.id}.final.json`), false);
});

// Intent (own-output-from-first-open): the identity the panel sends at Start is the one the host reads from its own handle on that file.
// Needs the built host tests (native lane output); where they are not built the test is skipped, which proves nothing.
test('the identity the panel reserves a clip by is the identity the host reads from the same file', async t => {
  const exe = process.env.XRB_HOST_TESTS_EXE ?? path.join(import.meta.dirname, '..', '..', '..', '.artifacts', 'native-ci', 'build', 'Release', 'host-tests.exe');
  if (!await fs.stat(exe).then(() => true, () => false)) return t.skip('host-tests.exe is not built here');
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  const host = execFileSync(exe, ['video-id', store.filePath(record)], { encoding: 'utf8' });
  assert.match(record.fileId ?? '', /^\d+:\d+$/);
  assert.equal(host, record.fileId);
});
