// Intent: XR2-979 review findings contain-video-storage and recover-only-abandoned-clips. The video library never writes
// through a link planted at `recordings` or the video folder, never leaves a stray temporary behind, and a clip whose writer
// is gone is recovered by one panel only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { VideoStore } from '../src/recordings-video.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const entry = { app: 'cube', appName: 'Cube', platform: 'desktop' as const, layout: 'single' as const, width: 320, height: 120 };

test('a link at the recordings folder is refused before anything is created through it', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), outside = await temporaryDirectory(t, { prefix: 'video-outside' });
  await fs.symlink(outside, path.join(user, 'recordings'), 'junction');
  await assert.rejects(new VideoStore(user).begin(entry), /link/);
  assert.deepEqual(await fs.readdir(outside), []);
});

test('a link at the video folder is refused too, and the export folder follows the same rule', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), outside = await temporaryDirectory(t, { prefix: 'video-outside' });
  await fs.mkdir(path.join(user, 'recordings'));
  await fs.symlink(outside, path.join(user, 'recordings', 'video'), 'junction');
  await assert.rejects(new VideoStore(user).begin(entry), /link/);
  assert.deepEqual(await fs.readdir(outside), []);
  await fs.rm(path.join(user, 'recordings', 'video'), { recursive: true });
  await fs.symlink(outside, path.join(user, 'recordings', '.export'), 'junction');
  await assert.rejects(new VideoStore(user).exportPath(), /link/);
});

test('a record write never reuses a planted temporary and leaves none behind', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin(entry);
  const folder = path.join(store.videoRoot, 'cube');
  await fs.writeFile(path.join(folder, `${record.id}.json.tmp`), 'planted');
  await store.write({ ...record, state: 'partial', reason: 'x' });
  assert.equal(await fs.readFile(path.join(folder, `${record.id}.json.tmp`), 'utf8'), 'planted');
  assert.deepEqual((await fs.readdir(folder)).filter(name => name.endsWith('.tmp')), [`${record.id}.json.tmp`]);
});

test('a clip with a recovery claim is left alone whoever holds it, and is recovered once the claim is removed', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  const claim = path.join(store.videoRoot, 'cube', `${record.id}.recovering`);
  await fs.writeFile(claim, String(process.ppid));
  await store.recover();
  assert.deepEqual(await store.list(), []);
  assert.equal(JSON.parse(await fs.readFile(path.join(store.videoRoot, 'cube', `${record.id}.json`), 'utf8')).state, 'recording');
  await fs.writeFile(claim, String(2 ** 22));
  await store.recover();
  assert.deepEqual(await store.list(), [], 'a claim of a gone panel is not taken over');
  await fs.rm(claim);
  await store.recover();
  const [kept] = await store.list();
  assert.equal(kept?.state, 'partial');
  await assert.rejects(fs.stat(claim));
});

// Intent: review finding recover-only-abandoned-clips: a recovery never displaces a live holder and releases only its own claim.
test('a recovery that finds its claim replaced by another panel leaves that panel claim in place', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const record = await store.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  const claim = path.join(store.videoRoot, 'cube', `${record.id}.recovering`);
  const other = `${process.ppid}:other-panel`;
  // The second panel takes the claim while the first is inside its recovery (the first reads the record under its claim).
  const original = store.finish.bind(store);
  store.finish = async (...args: Parameters<typeof original>) => { await fs.rm(claim, { force: true }); await fs.writeFile(claim, other); return original(...args); };
  await store.recover();
  assert.equal(await fs.readFile(claim, 'utf8'), other);
});

// Intent: review finding contain-video-storage: the sweep removes only stale files this store named.
test('the export sweep removes a stale staged export and leaves a file it did not name', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), store = new VideoStore(user);
  const staged = await store.exportPath();
  await store.releaseExport(staged);
  const stale = path.join(store.exportRoot, '123e4567-e89b-12d3-a456-426614174000.mp4'), foreign = path.join(store.exportRoot, 'notes.txt');
  await fs.writeFile(stale, 'x');
  await fs.writeFile(foreign, 'x');
  const old = new Date(Date.now() - 7_200_000);
  await fs.utimes(stale, old, old);
  await fs.utimes(foreign, old, old);
  await store.sweepExports();
  assert.deepEqual(await fs.readdir(store.exportRoot), ['notes.txt']);
});

// Intent: review finding recover-only-abandoned-clips: two panels recovering one clip at once finish it once.
test('two recoveries racing for one closed clip leave one partial record and no claim', async t => {
  const user = await temporaryDirectory(t, { prefix: 'video-store' }), first = new VideoStore(user), second = new VideoStore(user);
  const record = await first.begin({ ...entry, owner: 2 ** 22 });
  await fs.copyFile(FIXTURE, first.filePath(record));
  await Promise.all([first.recover(), second.recover()]);
  const listed = await first.list();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].state, 'partial');
  assert.deepEqual((await fs.readdir(path.join(first.videoRoot, 'cube'))).filter(name => name.includes('.recovering')), []);
});
