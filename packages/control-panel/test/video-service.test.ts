// Intent: XR2-968 pc-capture. One video at a time per run: Desktop and Station record through the display host, Browser and
// Headset stay off with a reason, a clip is kept when it ends early (host answer, run end, a full disk, a panel restart)
// and says why, and a clip with no playable fragment never becomes a tile. The fake host writes the real ffmpeg fixture
// where the real one writes its MP4.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { VideoService, type HostVideoStop, type VideoHostPort } from '../src/features/screenshots/video-service.ts';
import type { ScreenshotRun } from '../src/features/screenshots/service.ts';
import type { ScreenshotPlatform } from '../src/screenshots.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');

function setup(t: TestContext, platform: ScreenshotPlatform = 'station') {
  const state = { run: { phase: 'running', projectId: 'bundled:cube', projectName: 'Cube', platform } as ScreenshotRun, free: 100 * 1024 ** 3, stopAnswer: { ok: true, durationMs: 2000, width: 320, height: 120, stereo: true } as HostVideoStop, noFile: false, displayStereo: null as boolean | null, hostUnavailable: null as string | null, owner: {} as object | null, stops: 0, slowFree: null as null | (() => Promise<void>) };
  const listeners = { stopped: new Set<(a: HostVideoStop) => void>(), ended: new Set<() => void>() };
  let file = '';
  const host: VideoHostPort = {
    availability: () => state.hostUnavailable,
    owner: () => state.owner,
    writerPid: () => null,
    start: async (target, owner) => { if (owner !== state.owner) throw new Error('The run this video was started in has ended'); file = target; if (!state.noFile) await fs.copyFile(FIXTURE, target); return { width: 320, height: 120, stereo: state.displayStereo ?? platform === 'station', bitrate: 2_000_000 }; },
    stop: async owner => { if (owner !== state.owner) throw new Error('The run this video was started in has ended'); state.stops++; return state.stopAnswer; },
    onStopped: listener => { listeners.stopped.add(listener); return () => listeners.stopped.delete(listener); },
    onRunEnded: (listener, _owner) => { listeners.ended.add(listener); return () => listeners.ended.delete(listener); },
  };
  return temporaryDirectory(t, { prefix: 'video-svc' }).then(userRoot => {
    const service = new VideoService({ userRoot, run: () => state.run, host, freeBytes: async () => { await state.slowFree?.(); return state.free; }, pollMs: 20, endGraceMs: 10 });
    t.after(() => { for (const listener of listeners.ended) listener(); });
    return { service, state, listeners, userRoot, file: () => file };
  });
}

test('Stop keeps a complete stereo clip of the run in the user folder, listed newest first', async t => {
  const { service, userRoot, file } = await setup(t);
  const record = await service.start();
  assert.equal(service.status().phase, 'recording');
  const done = await service.stop();
  assert.deepEqual([done.state, done.layout, done.platform, done.width, done.height, done.durationMs], ['complete', 'sbs', 'station', 320, 120, 2000]);
  assert.equal(file().startsWith(path.join(userRoot, 'recordings', 'video', 'bundled-cube')), true);
  assert.deepEqual((await service.list()).map(r => r.id), [record.id]);
  assert.equal(service.status().phase, 'idle');
});

test('a Desktop clip is one view or a stereo pair as its display says, as on Station', async t => {
  // XR2-1081: a Desktop run in 3D reports stereo, so its clip keeps both eyes; a 2D Desktop run stays one view.
  for (const [stereo, layout] of [[false, 'single'], [true, 'sbs']] as const) {
    const { service, state } = await setup(t, 'desktop');
    state.displayStereo = stereo;
    await service.start();
    assert.equal((await service.stop()).layout, layout);
  }
});

test('Browser and Headset video stay off with their reason, and nothing is written', async t => {
  for (const platform of ['browser', 'headset'] as const) {
    const { service, userRoot } = await setup(t, platform);
    const status = service.status();
    assert.equal(status.available, false);
    assert.match(status.reason ?? '', /off until/);
    await assert.rejects(service.start(), /off until/);
    assert.deepEqual(await fs.readdir(userRoot), []);
  }
});

test('a host that cannot record, no running app and a nearly full disk each refuse with their reason', async t => {
  const { service, state } = await setup(t);
  state.hostUnavailable = 'This display host was built before video recording.';
  await assert.rejects(service.start(), /built before video/);
  state.hostUnavailable = null;
  state.free = 1024 ** 3 - 1;
  await assert.rejects(service.start(), /Less than 1 GB/);
  state.free = 10 * 1024 ** 3;
  state.run = { phase: 'idle', projectId: null };
  await assert.rejects(service.start(), /Start an app first/);
  assert.deepEqual(await service.list(), []);
});

test('only one clip records at a time', async t => {
  const { service } = await setup(t);
  await service.start();
  await assert.rejects(service.start(), /already being recorded/);
  await service.stop();
});

test('two starts at once begin one clip, never two', async t => {
  const { service } = await setup(t);
  const results = await Promise.allSettled([service.start(), service.start()]);
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  await service.stop();
});

test('when the host ends the clip itself the clip is kept as a partial with the host\'s reason', async t => {
  const { service, listeners } = await setup(t);
  const record = await service.start();
  for (const listener of listeners.stopped) listener({ ok: true, durationMs: 1500, width: 320, height: 120, stereo: true, reason: "The app's size changed while recording." });
  await new Promise(resolve => setTimeout(resolve, 30));
  const [kept] = await service.list();
  assert.deepEqual([kept.id, kept.state, kept.reason, kept.durationMs], [record.id, 'partial', "The app's size changed while recording.", 2000]);
});

test('when the run ends without the host answering, what is on disk is kept as a partial', async t => {
  const { service, listeners, file } = await setup(t);
  await service.start();
  const whole = await fs.readFile(file());
  await fs.writeFile(file(), whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20));
  for (const listener of listeners.ended) listener();
  await new Promise(resolve => setTimeout(resolve, 40));
  const [kept] = await service.list();
  assert.deepEqual([kept.state, kept.reason], ['partial', 'The app ended before the recording was stopped.']);
  assert.ok(kept.durationMs >= 1400 && kept.durationMs <= 1600, `the three whole fragments last about 1.5 s, not ${kept.durationMs}`);
});

test('a disk that fills ends the clip with a reason and keeps what was written', async t => {
  const { service, state } = await setup(t);
  await service.start();
  state.free = 256 * 1024 ** 2;
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(service.status().phase, 'recording', 'exactly 256 MiB free keeps recording');
  state.free = 256 * 1024 ** 2 - 1;
  await new Promise(resolve => setTimeout(resolve, 80));
  const [kept] = await service.list();
  assert.deepEqual([kept.state, kept.reason], ['partial', 'The disk was almost full.']);
  assert.equal(service.status().phase, 'idle');
});

test('a clip with no frame is refused with the host\'s reason and leaves no tile', async t => {
  const { service, state, userRoot } = await setup(t);
  state.noFile = true;
  state.stopAnswer = { ok: false, reason: 'No frame arrived before the recording stopped.' };
  await service.start();
  await assert.rejects(service.stop(), /Nothing was recorded: No frame arrived/);
  assert.deepEqual(await service.list(), []);
  assert.deepEqual(await fs.readdir(path.join(userRoot, 'recordings', 'video', 'bundled-cube')), []);
});

test('a clip the panel never finished is kept up to its last whole fragment on the next look, and an empty one is dropped', async t => {
  const { service } = await setup(t);
  const store = service.store;
  const cut = await store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', layout: 'sbs', width: 320, height: 120, takenAt: Date.parse('2026-12-30T10:00:00Z'), owner: 2 ** 22 });
  const whole = await fs.readFile(FIXTURE);
  await fs.writeFile(store.filePath(cut), whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20));
  const empty = await store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', layout: 'sbs', width: 320, height: 120, takenAt: Date.parse('2026-12-30T11:00:00Z'), owner: 2 ** 22 });
  await fs.writeFile(store.filePath(empty), '');
  // A header cut short may still hold footage this panel cannot read, so it is kept and says so, never deleted as empty.
  const unclear = await store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', layout: 'sbs', width: 320, height: 120, takenAt: Date.parse('2026-12-30T12:00:00Z'), owner: 2 ** 22 });
  await fs.writeFile(store.filePath(unclear), whole.subarray(0, 100));
  const listed = await service.list();
  assert.deepEqual(listed.map(r => [r.id, r.state]), [[unclear.id, 'partial'], [cut.id, 'partial']]);
  assert.match(listed[0].reason ?? '', /could not be checked/);
  assert.equal(listed[1].reason, 'The recording was interrupted before it finished.');
  await assert.rejects(fs.access(store.filePath(empty)));
  assert.equal((await fs.stat(store.filePath(unclear))).size, 100);
});

test('a run replaced while the disk is checked never gets the clip, and the new run is not touched', async t => {
  const { service, state, userRoot } = await setup(t);
  state.slowFree = async () => { state.owner = {}; };
  await assert.rejects(service.start(), /run ended before the recording started/);
  assert.equal(state.stops, 0);
  assert.equal(service.status().phase, 'idle');
  assert.deepEqual(await service.list(), []);
  assert.deepEqual(await fs.readdir(path.join(userRoot, 'recordings', 'video')).catch(() => []), []);
});

test('a disk poll that answers after the run was replaced stops nothing of the new run', async t => {
  const { service, state } = await setup(t);
  await service.start();
  const first = state.owner;
  let release = () => {};
  state.slowFree = () => new Promise<void>(resolve => { release = resolve; });
  state.free = 0;
  await new Promise(resolve => setTimeout(resolve, 60));
  state.owner = {};
  const stopsBefore = state.stops;
  release();
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.notEqual(first, state.owner);
  assert.equal(state.stops, stopsBefore);
});

// Intent: XR2-979 review finding pin-capture-to-owned-run. A writer that did not answer may still be writing: its file is not trimmed or listed, and an answer sent before the listeners were installed is not lost.
test('a stop the host never answered leaves the clip to its writer: it is not finished, trimmed or listed', async t => {
  const { service, state, userRoot, file } = await setup(t);
  await service.start();
  state.stopAnswer = { ok: false, reason: 'The display host did not answer the stop request', writerMayBeLive: true } as HostVideoStop;
  const before = await fs.readFile(file());
  await assert.rejects(service.stop(), /appears in Recordings once the host has ended/);
  assert.deepEqual(await fs.readFile(file()), before);
  assert.equal(service.status().phase, 'idle');
  assert.deepEqual(await service.store.list(), []);
  const record = JSON.parse(await fs.readFile(file().replace(/\.mp4$/, '.json'), 'utf8'));
  assert.equal(record.state, 'recording');
  assert.ok(userRoot);
});

test('a clip the host closes the moment it starts is saved, not lost between the start and the listener', async t => {
  const { service, listeners, state } = await setup(t);
  const host = (service as unknown as { ports: { host: VideoHostPort } }).ports.host;
  const start = host.start.bind(host);
  host.start = async (target, owner) => { const started = await start(target, owner); for (const listener of listeners.stopped) listener({ ok: true, durationMs: 2000, width: 320, height: 120, stereo: true }); return started; };
  await service.start();
  for (let i = 0; i < 50 && service.status().phase !== 'idle'; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(service.status().phase, 'idle');
  assert.equal(state.stops, 0);
  assert.deepEqual((await service.list()).map(r => r.state), ['complete']);
});

// Intent: XR2-979 review finding pin-capture-to-owned-run. A host that answers the stop with its writer still held is not closed: a failed sidecar write must not delete the file it still writes.
test('a failed sidecar write keeps the file when the host answers its stop with the writer still held', async t => {
  const { service, state, file } = await setup(t);
  const store = service.store as unknown as { write(record: unknown): Promise<void> }, write = store.write.bind(store); let writes = 0;
  store.write = async record => { if (++writes > 1) throw new Error('sidecar disk error'); return write(record); };
  state.stopAnswer = { ok: false, reason: 'still finalizing', writerMayBeLive: true } as HostVideoStop;
  await assert.rejects(service.start(), /sidecar disk error/);
  assert.ok((await fs.stat(file())).size > 0);
});

test('a failed sidecar write removes the clip once the host reports its writer closed', async t => {
  const { service, file } = await setup(t);
  const store = service.store as unknown as { write(record: unknown): Promise<void> }, write = store.write.bind(store); let writes = 0;
  store.write = async record => { if (++writes > 1) throw new Error('sidecar disk error'); return write(record); };
  await assert.rejects(service.start(), /sidecar disk error/);
  await assert.rejects(fs.stat(file()));
});
