// Intent: XR2-968 pc-capture. One video at a time per run: Desktop and Station record through the display host, Browser and Headset stay off with a reason, a clip is kept when it ends early (host answer, run end, a full disk, a panel restart)
// and says why, and a clip with no playable fragment never becomes a tile. The fake host writes the real ffmpeg fixture where the real one writes its MP4.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { HostVideoClips } from '../src/host-video.ts';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { VideoService, type HostClip, type HostVideoStop, type VideoHostPort } from '../src/features/screenshots/video-service.ts';
import type { VideoFormat } from '../src/video-formats.ts';
import { ScreenshotService, type ScreenshotRun } from '../src/features/screenshots/service.ts';
import type { ScreenshotPlatform } from '../src/screenshots.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');

function setup(t: TestContext, platform: ScreenshotPlatform = 'station', timing: { openMs?: number; closeMs?: number } = {}) {
  const state = { run: { phase: 'running', projectId: 'bundled:cube', projectName: 'Cube', platform } as ScreenshotRun, free: 100 * 1024 ** 3, stopAnswer: { ok: true, durationMs: 2000, width: 320, height: 120 } as HostVideoStop, formats: [] as string[], fileIds: [] as string[], noFile: false, format: 'h264' as VideoFormat, offered: null as VideoFormat[] | null, hostUnavailable: null as string | null, owner: {} as object | null, stops: 0, polls: 0, slowFree: null as null | (() => Promise<void>),
    /** A host that never opens the clip, or refuses it with this reason. */
    openHangs: false, openRefused: null as string | null,
    /** A host that does not answer Stop until `closeClip` is called. */
    stopHangs: false, closeClip: null as null | ((answer: HostVideoStop) => void) };
  let file = '';
  const host: VideoHostPort = {
    availability: () => state.hostUnavailable,
    owner: () => state.owner,
    writerPid: () => process.pid,
    start: (target, format, owner, fileId): HostClip => {
      state.formats.push(format);
      state.fileIds.push(fileId);
      if (owner !== state.owner) throw new Error('The run this video was started in has ended');
      file = target;
      let close!: (answer: HostVideoStop) => void;
      const closed = new Promise<HostVideoStop>(resolve => { close = resolve; });
      state.closeClip = close;
      const opened = state.openHangs ? new Promise<never>(() => {}) : state.openRefused ? Promise.reject(new Error(state.openRefused))
        : (async () => { if (!state.noFile) await fs.copyFile(FIXTURE, target); return { width: 320, height: 120 }; })();
      opened.catch(() => {});
      if (state.openRefused) close({ ok: false, refused: true, reason: state.openRefused });
      return { opened, closed, stop: () => { state.stops++; if (!state.stopHangs) close(state.openHangs ? { ok: false, refused: true, reason: 'The video was stopped before it opened.' } : state.stopAnswer); } };
    },
  };
  return temporaryDirectory(t, { prefix: 'video-svc' }).then(userRoot => {
    const service = new VideoService({ userRoot, run: () => state.run, host, format: async () => state.format, offered: async () => state.offered ?? ['h264', 'hevc', 'av1'], processStart: async () => null, freeBytes: async () => { state.polls++; await state.slowFree?.(); return state.free; }, pollMs: 20, openMs: timing.openMs ?? 10_000, closeMs: timing.closeMs ?? 10_000 });
    t.after(() => { state.closeClip?.({ ok: false }); });
    return { service, state, userRoot, file: () => file };
  });
}

/** Waits for an observable milestone, never a fixed time: the test fails by its own deadline, not by a guess at I/O speed. */
async function until(condition: () => boolean | Promise<boolean>, what: string): Promise<void> {
  for (let i = 0; i < 1500; i++) { if (await condition()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
  assert.fail(`timed out waiting for ${what}`);
}
const idle = (service: VideoService) => until(() => service.status().phase === 'idle', 'the clip to settle');

test('Stop keeps a complete clip of the run in the user folder, listed newest first', async t => {
  const { service, userRoot, file, state } = await setup(t);
  const record = await service.start();
  assert.deepEqual(state.formats, ['h264'], 'the Recorder\'s format setting is what the host is asked for');
  // Intent (own-output-from-first-open): the host is told the identity of the very file the panel reserved, which Windows adopts by that identity.
  const reserved = await fs.stat(file(), { bigint: true });  // the 64-bit file number is exact only as a bigint
  assert.deepEqual(state.fileIds, [`${reserved.dev}:${reserved.ino}`]);
  assert.equal(service.status().phase, 'recording');
  const done = await service.stop();
  assert.deepEqual([done.state, done.platform, done.width, done.height, done.durationMs], ['complete', 'station', 320, 120, 2000]);
  assert.equal(file().startsWith(path.join(userRoot, 'recordings', 'video', 'bundled-cube')), true);
  assert.deepEqual((await service.list()).map(r => r.id), [record.id]);
  assert.equal(service.status().phase, 'idle');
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

test('only one clip records at a time, even for two starts at once', async t => {
  const { service } = await setup(t);
  const results = await Promise.allSettled([service.start(), service.start()]);
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  await assert.rejects(service.start(), /already being recorded/);
  await service.stop();
});

test('when the host ends the clip itself the clip is kept as a partial with the host\'s reason', async t => {
  const { service, state } = await setup(t);
  const record = await service.start();
  state.closeClip!({ ok: true, durationMs: 1500, width: 320, height: 120, reason: "The app's size changed while recording." });
  await idle(service);
  const [kept] = await service.list();
  assert.deepEqual([kept.id, kept.state, kept.reason, kept.durationMs], [record.id, 'partial', "The app's size changed while recording.", 2000]);
});

test('when the run ends without the host answering, what is on disk is kept as a partial', async t => {
  const { service, state, file } = await setup(t);
  await service.start();
  const whole = await fs.readFile(file());
  await fs.writeFile(file(), whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20));
  state.closeClip!({ ok: false, reason: 'The app ended before the recording was stopped.' });
  await idle(service);
  const [kept] = await service.list();
  assert.deepEqual([kept.state, kept.reason], ['partial', 'The app ended before the recording was stopped.']);
  assert.ok(kept.durationMs >= 1400 && kept.durationMs <= 1600, `the three whole fragments last about 1.5 s, not ${kept.durationMs}`);
});

test('a disk that fills ends the clip with a reason and keeps what was written', async t => {
  const { service, state } = await setup(t);
  await service.start();
  state.free = 256 * 1024 ** 2;
  const seen = state.polls;
  await until(() => state.polls >= seen + 2, 'two disk polls at exactly the limit');
  assert.equal(service.status().phase, 'recording', 'exactly 256 MiB free keeps recording');
  state.free = 256 * 1024 ** 2 - 1;
  await idle(service);
  const [kept] = await service.list();
  assert.deepEqual([kept.state, kept.reason], ['partial', 'The disk was almost full.']);
  assert.equal(service.status().phase, 'idle');
});

test('a clip with no frame is refused with the host\'s reason and leaves no tile', async t => {
  const { service, state, userRoot } = await setup(t);
  state.noFile = true;
  state.stopAnswer = { ok: false, refused: true, reason: 'No frame arrived before the recording stopped.' };
  await service.start();
  await assert.rejects(service.stop(), /Nothing was recorded: No frame arrived/);
  assert.deepEqual(await service.list(), []);
  assert.deepEqual(await fs.readdir(path.join(userRoot, 'recordings', 'video', 'bundled-cube')), []);
});

test('a clip the panel never finished is kept up to its last whole fragment on the next look, and an empty one is dropped', async t => {
  const { service } = await setup(t);
  const store = service.store;
  const cut = await store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', width: 320, height: 120, takenAt: Date.parse('2026-12-30T10:00:00Z'), owner: 2 ** 22 });
  const whole = await fs.readFile(FIXTURE);
  await fs.writeFile(store.filePath(cut), whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20));
  const empty = await store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', width: 320, height: 120, takenAt: Date.parse('2026-12-30T11:00:00Z'), owner: 2 ** 22 });
  await fs.writeFile(store.filePath(empty), '');
  // A header cut short may still hold footage this panel cannot read: its bytes stay and no tile is made, so nothing unreadable is listed.
  const unclear = await store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', width: 320, height: 120, takenAt: Date.parse('2026-12-30T12:00:00Z'), owner: 2 ** 22 });
  await fs.writeFile(store.filePath(unclear), whole.subarray(0, 100));
  const listed = await service.list();
  assert.deepEqual(listed.map(r => [r.id, r.state]), [[cut.id, 'partial']]);
  assert.equal(listed[0].reason, 'The recording was interrupted before it finished.');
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
  let release: (() => void) | null = null;
  state.slowFree = () => new Promise<void>(resolve => { release = resolve; });
  state.free = 0;
  await until(() => release !== null, 'the poll to be waiting on the disk');
  state.owner = {};
  state.closeClip!({ ok: false, reason: 'The app ended before the recording was stopped.' });
  const stopsBefore = state.stops;
  await idle(service);
  (release as unknown as () => void)();
  await new Promise(resolve => setImmediate(resolve));
  assert.notEqual(first, state.owner);
  assert.equal(state.stops, stopsBefore);
});

test('a stop the host is slow to answer leaves the clip untouched until its writer closes, then keeps it', async t => {
  const { service, state, file } = await setup(t, 'station', { closeMs: 50 });
  await service.start();
  state.stopHangs = true;
  const before = await fs.readFile(file());
  await assert.rejects(service.stop(), /still finishing the video/);
  assert.deepEqual(await fs.readFile(file()), before);
  assert.equal(service.status().phase, 'stopping');
  assert.deepEqual(await service.store.list(), []);
  await assert.rejects(service.start(), /already being recorded/);
  state.closeClip!({ ok: true, durationMs: 2000, width: 320, height: 120 });
  await idle(service);
  assert.deepEqual((await service.list()).map(r => r.state), ['complete']);
});

test('a host that refuses the clip, or never opens it, leaves no tile and no record', async t => {
  const refused = await setup(t);
  refused.state.openRefused = 'The page could not be converted for the video encoder.';
  await assert.rejects(refused.service.start(), /could not be converted/);
  assert.equal(refused.service.status().phase, 'idle');
  const silent = await setup(t, 'station', { openMs: 50, closeMs: 5000 });
  silent.state.openHangs = true;
  await assert.rejects(silent.service.start(), /did not start the video in time/);
  assert.equal(silent.state.stops, 1);
  for (const { service, userRoot } of [refused, silent]) {
    assert.deepEqual(await service.list(), []);
    assert.deepEqual(await fs.readdir(path.join(userRoot, 'recordings', 'video', 'bundled-cube')), []);
  }
});

test('a clip closed in the same turn as its start stays listed', async t => {
  const { service, state } = await setup(t);
  const host = (service as unknown as { ports: { host: VideoHostPort } }).ports.host;
  const start = host.start.bind(host);
  host.start = (target, format, owner) => { const clip = start(target, format, owner); void clip.opened.then(() => state.closeClip!({ ok: true, frames: 60, durationMs: 2000, width: 320, height: 120 })); return clip; };
  await service.start().catch(() => {});
  await idle(service);
  assert.equal(state.stops, 0, 'a clip the host already closed is not stopped again');
  assert.deepEqual((await service.list()).map(r => r.state), ['complete']);
});

test('a Start that timed out and then saw the host exit keeps a partial clip, or removes it when nothing was written', async t => {
  for (const [answer, expected] of [[{ ok: true, frames: 60, durationMs: 2000, width: 320, height: 120, reason: 'The app ended.' }, ['partial']], [{ ok: false, reason: 'No frame arrived.' }, []]] as const) {
    const { service, state, file } = await setup(t, 'station', { openMs: 40, closeMs: 40 });
    state.openHangs = true;
    state.stopHangs = true;
    await assert.rejects(service.start(), /did not start the video in time/);
    if (answer.ok) await fs.copyFile(FIXTURE, file());
    state.closeClip!(answer);
    await idle(service);
    assert.deepEqual((await service.list()).map(r => r.state), expected);
    // The timeout came first, so it stays the clip's reason whatever the host says when it closes.
    if (answer.ok) assert.match((await service.list())[0].reason ?? '', /did not start the video in time/);
  }
});

// Intent: XR2-979 review finding commit-quiet-fragments-and-stop-on-failure. The settlement here is the real one: the display host
// is an actual process that dies after a Start timeout, and its 'close' event, not a message, ends the clip. The footage is one whole fragment and a torn tail; the clip is listed as that fragment and the timeout stays its reason.
test('a display host process that dies after a Start timeout leaves its one whole fragment as a partial clip with the timeout as its reason', async t => {
  const child = spawn(process.execPath, ['-e', 'process.stdin.resume()'], { stdio: ['pipe', 'ignore', 'ignore'] });
  t.after(() => { child.kill(); });
  const clips = new HostVideoClips(), owner = {}, whole = await fs.readFile(FIXTURE);
  const firstFragmentEnd = whole.indexOf(Buffer.from('moof'), whole.indexOf(Buffer.from('moof')) + 1) - 4;
  let target = '';
  const host: VideoHostPort = { availability: () => null, owner: () => owner, writerPid: () => child.pid ?? null,
    start: (file, format, _owner, fileId) => { target = file; return clips.start(child, file, format, fileId); } };
  const userRoot = await temporaryDirectory(t, { prefix: 'video-real-close' });
  const service = new VideoService({ userRoot, run: () => ({ phase: 'running', projectId: 'bundled:cube', projectName: 'Cube', platform: 'station' } as ScreenshotRun), host, format: async () => 'h264', offered: async () => ['h264'], processStart: async () => null, freeBytes: async () => 100 * 1024 ** 3, pollMs: 20, openMs: 40, closeMs: 40 });
  await assert.rejects(service.start(), /did not start the video in time/);
  await fs.writeFile(target, Buffer.concat([whole.subarray(0, firstFragmentEnd), Buffer.alloc(40, 7)]));
  const gone = new Promise(resolve => child.once('close', resolve));
  child.kill();
  await gone;
  await idle(service);
  const [clip] = await service.list();
  assert.deepEqual(clip.state, 'partial');
  assert.equal(clip.playableBytes, firstFragmentEnd, 'the clip ends where its one whole fragment does, not after the torn tail');
  assert.match(clip.reason ?? '', /did not start the video in time/);
});

test('a refusal for an occupied output leaves the other file as it was and lists no clip', async t => {
  const { service, state, userRoot } = await setup(t);
  state.openRefused = 'A video with that name already exists.';
  const host = (service as unknown as { ports: { host: VideoHostPort } }).ports.host;
  const start = host.start.bind(host);
  host.start = (target, format, owner) => { writeFileSync(target, 'not this clip'); return start(target, format, owner); };
  await assert.rejects(service.start(), /already exists/);
  const folder = path.join(userRoot, 'recordings', 'video', 'bundled-cube');
  assert.deepEqual((await fs.readdir(folder)).filter(name => name.endsWith('.mp4')).length, 1);
  assert.equal(await fs.readFile(path.join(folder, (await fs.readdir(folder)).find(name => name.endsWith('.mp4'))!), 'utf8'), 'not this clip');
  assert.deepEqual(await service.list(), []);
});

test('free space that cannot be read refuses Start, and one that keeps failing ends the clip with its reason', async t => {
  const { service, state } = await setup(t);
  const real = state.free;
  state.free = NaN;
  (service as unknown as { ports: { freeBytes(): Promise<number> } }).ports.freeBytes = async () => { throw new Error('no volume'); };
  await assert.rejects(service.start(), /could not be read/);
  (service as unknown as { ports: { freeBytes(): Promise<number> } }).ports.freeBytes = async () => real;
  await service.start();
  (service as unknown as { ports: { freeBytes(): Promise<number> } }).ports.freeBytes = async () => { throw new Error('no volume'); };
  await until(() => state.stops > 0, 'the clip to be stopped for the unreadable space');
  await idle(service);
  assert.match((await service.list())[0].reason ?? '', /free space could not be read/);
});

// Intent (XR2-1101): only formats this PC records are started. A saved choice that is valid but not offered is refused with a reason, no clip is written, and choosing an offered format reaches Start.
test('a saved format this PC does not offer is refused, and an offered one starts', async t => {
  const { service, state, userRoot } = await setup(t);
  state.offered = ['h264'];
  state.format = 'hevc';
  await assert.rejects(service.start(), /cannot record MP4 .{1,3} HEVC.*Recorder settings/);
  assert.deepEqual(state.formats, []);
  assert.deepEqual(await fs.readdir(path.join(userRoot, 'recordings', 'video')).catch(() => []), []);
  state.format = 'h264';
  await service.start();
  assert.deepEqual(state.formats, ['h264']);
});

test('a PC that offers no format refuses Start without asking for another format', async t => {
  const { service, state } = await setup(t);
  state.offered = [];
  await assert.rejects(service.start(), /records no video format/);
  await assert.rejects(service.start(), error => !/Choose another/.test((error as Error).message));
  assert.deepEqual(state.formats, []);
});

// Intent (XR2-979 review): the running adapter's reason refuses Start and shows on status even when every format is offered.
test('a host that reports Video off refuses Start with its reason while formats are offered', async t => {
  const { service, state } = await setup(t);
  state.offered = ['h264', 'hevc', 'av1'];
  state.hostUnavailable = 'Intel Quick Sync recording is not available in this release.';
  await assert.rejects(service.start(), /Intel Quick Sync/);
  assert.equal(service.status().available, false);
  assert.match(service.status().reason ?? '', /Intel Quick Sync/);
  assert.deepEqual(await service.list(), []);
});

test('an admitted Browser writer uses the existing reservation and finalizes on Stop', async t => {
  const userRoot = await temporaryDirectory(t, { prefix: 'browser-video' }), owner = {};
  let finish!: (answer: HostVideoStop) => void, called = 0;
  const browser: VideoHostPort = {
    availability: () => null, owner: () => owner, writerPid: () => process.pid,
    start: (file, format, actualOwner, fileId) => {
      assert.equal(actualOwner, owner); assert.equal(format, 'h264'); assert.match(fileId, /^\d+:\d+$/); called++;
      const opened = fs.copyFile(FIXTURE, file).then(() => ({ width: 320, height: 120 }));
      const closed = new Promise<HostVideoStop>(resolve => { finish = resolve; });
      return { opened, closed, stop: () => finish({ ok: true }) };
    },
  };
  const service = new VideoService({ userRoot, run: () => ({ phase: 'running', projectId: 'browser-app', platform: 'browser' }), host: browser, browser,
    format: async () => 'h264', freeBytes: async () => 10 * 1024 ** 3, processStart: async () => null });
  const opened = await service.start(), saved = await service.stop();
  assert.equal(called, 1); assert.equal(saved.id, opened.id); assert.equal(saved.state, 'complete');
  assert.equal(saved.platform, 'browser'); assert.deepEqual((await service.list()).map(record => record.id), [opened.id]);
});

test('the screenshot service exposes only its verified Browser writer', async t => {
  const { ScreenshotService } = await import('../src/features/screenshots/service.ts');
  const userRoot = await temporaryDirectory(t, { prefix: 'screenshot-browser-video' });
  const browser: VideoHostPort = { availability: () => null, owner: () => ({}), writerPid: () => process.pid, start: () => { throw new Error('not started'); } };
  const screenshots = new ScreenshotService({ workspace: userRoot, userRoot, run: () => ({ phase: 'running', projectId: 'app', platform: 'browser' }),
    capturePreviewPage: async () => Buffer.alloc(0), captureHostPage: async () => ({ stereo: false }), captureHeadset: async () => { throw new Error('unused'); },
    openFolder: async () => {}, takeFile: async () => null, videoBrowser: browser });
  assert.equal(screenshots.video.status().available, true);
});

test('ending a Browser run stops its own writer and keeps a partial clip', async t => {
  const userRoot = await temporaryDirectory(t, { prefix: 'browser-video-end' }), owner = {};
  let finish!: (answer: HostVideoStop) => void, stops = 0;
  const browser: VideoHostPort = { availability: () => null, owner: () => owner, writerPid: () => process.pid,
    start: file => {
      const closed = new Promise<HostVideoStop>(resolve => { finish = resolve; });
      return { opened: fs.copyFile(FIXTURE, file).then(() => ({ width: 320, height: 120 })), closed, stop: () => { stops++; finish({ ok: true }); } };
    } };
  const service = new VideoService({ userRoot, run: () => ({ phase: 'running', projectId: 'app', platform: 'browser' }), host: browser, browser,
    format: async () => 'h264', freeBytes: async () => 10 * 1024 ** 3, processStart: async () => null });
  await service.start(); await Promise.all([service.endBrowserRun(), service.endBrowserRun()]);
  const [saved] = await service.list();
  assert.equal(stops, 1); assert.equal(saved.state, 'partial'); assert.match(saved.reason ?? '', /app ended/);
});
