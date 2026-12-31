// Intent (captain, XR2-1124 and its approved plan): after each capture-service photo XR Build reads, read-only, whether the Quest
// syncs it to the wearer's Meta account, returns only fixed words (never a log line, account, file name or address), and tells
// the person once in Recordings when sync is on.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HeadsetLink, parseMediaSync, type AdbResult, type MediaSyncReading } from '../src/headset-adb.ts';
import { ScreenshotService } from '../src/features/screenshots/service.ts';
import type { HeadsetPhoto } from '../src/headset-eye-capture.ts';

const SERIAL = '2G0YC1ZF8K03EY';
const CLOCK = 1782000000.5;
const ok = (stdout = ''): AdbResult => ({ code: 0, stdout, stderr: '' });
const stamp = (seconds: number) => (CLOCK + seconds).toFixed(3);
const SYNC_TAG = 'I SimpleMediaSyncUtils:';
/** Log lines as `logcat -v epoch` prints them; `at` is seconds after the clock the panel read. */
const line = (at: number, text: string) => `${stamp(at)}  1234  1250 ${text}`;

const verbOf = (args: string[]) => args[2] === 'shell' ? args[3] : args[2];

/** A Quest that takes one photo on TAKE_SCREENSHOT and answers its log with `log`, once a capture was requested. */
function quest(log: string[], clocks: number[] = [0]) {
  const calls: string[][] = [];
  let taken = false, clockAt = 0, shots = 0;
  const run = async (args: string[]): Promise<AdbResult> => {
    calls.push(args);
    const verb = verbOf(args), rest = args;
    if (verb === 'logcat') return rest.includes('-t') ? ok(`--------- beginning of main\n${line(clocks[Math.min(clockAt++, clocks.length - 1)], 'I Other: alive')}\n`) : ok(taken ? `${log.join('\n')}\n` : '');
    if (verb === 'am') { taken = true; shots++; return ok('Starting service'); }
    if (verb === 'ls') return ok(Array.from({ length: shots }, (_, at) => `Oculus_${at}.jpg\n`).join(''));
    if (verb === 'stat') return ok('4096\n');
    if (verb === 'pull') return ok('1 file pulled');
    return ok();
  };
  return { calls, link: new HeadsetLink({ run, wifi: { read: async () => null, write: async () => undefined } }) };
}
const take = (log: string[], window = { windowMs: 60 }) => {
  const adb = quest(log);
  return adb.link.captureScreenshot(SERIAL, 'unused.jpg', { pollMs: 1, syncPollMs: 5, syncWindowMs: window.windowMs }).then(async ({ mediaSync }) => ({ ...adb, reading: await mediaSync }));
};

test('sync on: the preference, the upload and when it came are read after the file is removed', async () => {
  const { reading, calls } = await take([line(0.4, `${SYNC_TAG} media sync preference is enabled: true`), line(3, 'I MetaCamSync: media_sync_succeed')]);
  assert.equal(reading.preference, 'on');
  assert.deepEqual(reading.events, [{ name: 'media_sync_succeed', seconds: 3, removal: 'after' }]);
  assert.equal(reading.since, stamp(0));
  const verbs = calls.map(call => verbOf(call) === 'logcat' ? (call.includes('-t') ? 'clock' : 'sync') : verbOf(call) === 'am' ? 'photo' : verbOf(call) === 'rm' ? 'removed' : verbOf(call));
  assert.ok(verbs.indexOf('clock') < verbs.indexOf('photo'), 'the clock is read before TAKE_SCREENSHOT');
  assert.ok(verbs.indexOf('sync') > verbs.indexOf('removed'), 'the sync log is read after the file was removed');
  const read = calls.find(call => call.includes('-T'))!;
  assert.deepEqual(read.slice(3, 10), ['logcat', '-d', '-v', 'epoch', '-T', stamp(0), '-e']);
  assert.match(read[10], /media sync preference is enabled: \(true\|false\)\|\(media\|auto\)_sync_\[a-z_\]\+/);
});

test('an upload logged before XR Build removed the file reads as before the removal', () => {
  const reading = parseMediaSync([line(0.2, 'I Tag: media_sync_succeed')].join('\n'), { since: stamp(0), removedAfter: 1.4 });
  assert.deepEqual(reading.events, [{ name: 'media_sync_succeed', seconds: 0.2, removal: 'before' }]);
  assert.equal(reading.removedAfter, 1.4);
});

test('sync off: the preference reads off and the refusal ends the wait', async () => {
  const { reading, calls } = await take([line(0.4, `${SYNC_TAG} media sync preference is enabled: false`), line(0.5, 'I MetaCamSync: auto_sync_not_allow')], { windowMs: 5_000 });
  assert.equal(reading.preference, 'off');
  assert.deepEqual(reading.events.map(event => event.name), ['auto_sync_not_allow']);
  assert.equal(calls.filter(call => call.includes('-T')).length, 1, 'it stops polling at auto_sync_not_allow');
});

test('a silent log reads as unread with no events', async () => {
  const { reading, calls } = await take([]);
  assert.deepEqual({ preference: reading.preference, events: reading.events }, { preference: 'unread', events: [] });
  assert.ok(calls.filter(call => call.includes('-T')).length > 1, 'it polls until its window ends');
});

test('lines from before the capture are ignored', () => {
  const reading = parseMediaSync([line(-5, `${SYNC_TAG} media sync preference is enabled: true`), line(-4, 'I Tag: media_sync_succeed')].join('\n'), { since: stamp(0) });
  assert.deepEqual({ preference: reading.preference, events: reading.events }, { preference: 'unread', events: [] });
});

test('an email address, an account or a content address in a line never reaches the reading', async () => {
  const log = [
    line(0.4, `${SYNC_TAG} media sync preference is enabled: true for account jane.doe@example.com`),
    line(2, 'I MetaCamSync: media_sync_succeed for jane.doe@example.com content://media/external/images/media/4711 /sdcard/Oculus/Screenshots/Oculus_20261231.jpg at 192.168.1.42:5555'),
    line(2.1, 'I MetaCamSync: file Oculus_20261231.jpg uploaded by jane.doe@example.com media_sync_Jane_Doe'),
  ];
  const { reading } = await take(log);
  const text = JSON.stringify(reading);
  for (const secret of ['@', 'example', 'jane', 'content:', '4711', 'Oculus', 'sdcard', '192.168', 'Doe']) assert.equal(text.includes(secret), false, `${secret} leaked: ${text}`);
  assert.deepEqual(reading.events.map(event => event.name), ['media_sync_succeed']);
});

test('a log that cannot be read, or has no clock, reads as unread and never throws', async () => {
  const link = new HeadsetLink({ run: async () => ({ code: 1, stdout: '', stderr: 'logcat: closed', transportFailure: 'process' }), wifi: { read: async () => null, write: async () => undefined } });
  assert.equal(await link.mediaSyncClock(SERIAL), null);
  assert.equal((await link.readMediaSync(SERIAL, null)).preference, 'unread');
  assert.equal((await link.readMediaSync(SERIAL, { headset: stamp(0), pcAt: Date.now() }, { pollMs: 1, windowMs: 5 })).preference, 'unread');
});

// The service: the note is due once sync was read as on, shown until Got it, saved on this PC.
const headsetPhoto = (file: string, mediaSync: Promise<MediaSyncReading>): HeadsetPhoto => ({ stereo: false, mode: 'mr', file, mediaSync });
async function service(t: TestContext, readings: MediaSyncReading[], userRoot?: string) {
  const root = userRoot ?? await temporaryDirectory(t, { prefix: 'user' });
  const workspace = await temporaryDirectory(t, { prefix: 'ws' });
  const jpg = Buffer.concat([Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex'), Buffer.from('ffc0000b0800030006010111', 'hex'), Buffer.alloc(8)]);
  const next = readings.slice();
  const shots = new ScreenshotService({
    workspace, userRoot: root,
    run: () => ({ phase: 'running', projectId: 'demo', projectName: 'Demo', platform: 'headset' }),
    capturePreviewPage: async () => new Uint8Array(), captureHostPage: async () => ({ stereo: false }),
    captureHeadset: async target => { const file = target.replace(/\.png$/, '.jpg'); await (await import('node:fs/promises')).writeFile(file, jpg); return headsetPhoto(file, Promise.resolve(next.shift()!)); },
    mediaSyncWindow: async () => null, openFolder: async () => undefined,
  });
  return { shots, root };
}
const reading = (preference: MediaSyncReading['preference']): MediaSyncReading => ({ preference, events: [], since: stamp(0), removedAfter: 1 });

test('the Recordings note is due after a capture read as sync on, until Got it, and then not again', async t => {
  const { shots, root } = await service(t, [reading('on'), reading('on')]);
  assert.equal((await shots.list()).mediaSyncNote, false, 'nothing is shown before any capture');
  const record = await shots.capture({ waitForMediaSync: true });
  assert.equal(record.mediaSync?.preference, 'on');
  assert.equal((await shots.list()).mediaSyncNote, true);
  await shots.acknowledgeMediaSyncNote();
  assert.equal((await shots.list()).mediaSyncNote, false);
  await shots.capture({ waitForMediaSync: true });
  assert.equal((await shots.list()).mediaSyncNote, false, 'a later on reading does not bring it back');
  const again = (await service(t, [], root)).shots;
  assert.equal((await again.list()).mediaSyncNote, false, 'Got it is saved on this PC, not in the session');
});

test('no note when sync reads off or unread', async t => {
  const { shots } = await service(t, [reading('off'), reading('unread')]);
  await shots.capture({ waitForMediaSync: true });
  await shots.capture({ waitForMediaSync: true });
  assert.equal((await shots.list()).mediaSyncNote, false);
});

// Intent (captain, on XR2-1124's pull request): a silent Quest log must never hold what the person sees. The photo is finished when it is
// saved and pulled; the reading runs on its own and ends with the run.
test('with a silent log the photo is finished at once and the reading follows on its own', async () => {
  const adb = quest([]);
  const started = Date.now();
  const { mediaSync } = await adb.link.captureScreenshot(SERIAL, 'unused.jpg', { pollMs: 1, syncPollMs: 100, syncWindowMs: 1_500 });
  assert.ok(Date.now() - started < 80, 'the photo does not wait for the reading');
  assert.equal(adb.calls.filter(call => call.includes('-T')).length, 0, 'no log read has happened when the photo returns');
  assert.equal((await mediaSync).preference, 'unread');
  assert.ok(adb.calls.filter(call => call.includes('-T')).length > 1);
});

test('two photos in quick succession keep their own readings', async () => {
  const log = [line(1, 'I MetaCamSync: media_sync_started'), line(3.5, 'I MetaCamSync: media_sync_started')];
  const adb = quest(log, [0, 2]);
  const first = await adb.link.captureScreenshot(SERIAL, 'a.jpg', { pollMs: 1, syncPollMs: 20, syncWindowMs: 300 });
  const second = await adb.link.captureScreenshot(SERIAL, 'b.jpg', { pollMs: 1, syncPollMs: 20, syncWindowMs: 300 });
  const [one, two] = await Promise.all([first.mediaSync, second.mediaSync]);
  assert.deepEqual(one.events.map(event => event.seconds), [1], 'the first photo ends where the second began');
  assert.deepEqual(two.events.map(event => event.seconds), [1.5]);
});

test('ending the run ends a reading that is still running, with what it had', async () => {
  const adb = quest([]);
  const { mediaSync } = await adb.link.captureScreenshot(SERIAL, 'unused.jpg', { pollMs: 1, syncPollMs: 50, syncWindowMs: 30_000 });
  adb.link.cancelMediaSync();
  const started = Date.now();
  assert.equal((await mediaSync).preference, 'unread');
  assert.ok(Date.now() - started < 500, 'it ended long before its 30 s window');
});
