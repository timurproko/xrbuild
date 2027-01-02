// The Quest video probe against a stand-in capture service: no real Quest was used, and the stand-in MP4 holds dummy media bytes.
// It shows simulated command order, header parsing and the probe's own rules (what it may stop, copy and remove); it cannot
// show real transport or firmware behavior, playable footage, passthrough, which eye a clip holds, or the absence of a prompt.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { runVideoProbe } from '../src/headset-video-route.ts';
import { brief, probeVideo, readClip, type ProbeOptions } from '../src/headset-video-probe.ts';
import { mp4, StandInCapture } from './fixtures/stand-in-capture.ts';

const callsOf = (quest: StandInCapture, word: string) => quest.calls.flatMap((call, index) => call.includes(word) ? [index] : []);
const STOP_CALLS = (quest: StandInCapture) => callsOf(quest, 'STOP_INTERNAL_CAPTURE_TO_DISK').length;
async function probe(t: test.TestContext, quest: StandInCapture, extra: Partial<ProbeOptions> = {}) {
  const directory = await temporaryDirectory(t, { prefix: 'video-probe' });
  const result = await probeVideo({ run: quest.run, serial: quest.serial, directory, end: { kind: 'stop', afterMs: 8000 }, now: quest.clock, sleep: quest.sleep, ...extra });
  return { result, directory };
}
const down = async () => true;

test('the first start command that records is used; its clip is pulled only after Stop, read, and removed after the copy', async t => {
  const quest = new StandInCapture();
  quest.files.set('Video-earlier.mp4', mp4({ seconds: 2 }));
  const { result, directory } = await probe(t, quest);
  assert.equal(result.fault, undefined);
  assert.deepEqual(result.attempts.map(attempt => attempt.id), ['foreground-1080']);
  assert.match(result.attempts[0].source, /metavr CLI/);
  assert.deepEqual(result.untried, ['service-1080', 'service-default']);
  assert.deepEqual([result.used, result.confirmed, result.endedBy], ['foreground-1080', 'property', 'stop']);
  assert.deepEqual(result.device, { model: 'Meta Quest 3', build: 'TQ3A.230901.001' });
  const [file] = result.files;
  assert.equal(result.files.length, 1);
  assert.deepEqual([file.pulled, file.removed, file.clip?.playable, file.clip?.width, file.clip?.height, file.clip?.fps, file.clip?.durationMs], [true, true, true, 1920, 1080, 30, 8000]);
  assert.ok(existsSync(path.join(directory, file.name)));
  assert.deepEqual([...quest.files.keys()], ['Video-earlier.mp4'], 'the wearer\'s own earlier clip is never touched');
  const [start] = callsOf(quest, 'START_INTERNAL_CAPTURE_TO_DISK'), [stop] = callsOf(quest, 'STOP_INTERNAL_CAPTURE_TO_DISK'), [pull] = callsOf(quest, 'pull'), [rm] = callsOf(quest, 'rm');
  assert.ok(start < stop && stop < pull && pull < rm, `order was ${[start, stop, pull, rm]}`);
  assert.deepEqual(result.kept, []);
});

test('a refused start goes on to the next candidate, in the fixed order, and logs each exact answer', async t => {
  const quest = new StandInCapture();
  quest.refuse.add('start-foreground-service');
  const { result } = await probe(t, quest);
  assert.deepEqual(result.attempts.map(attempt => [attempt.id, attempt.started]), [['foreground-1080', false], ['service-1080', true]]);
  assert.match(result.attempts[0].answer, /^exit 0: Error: app is in background uid null$/);
  assert.equal(result.used, 'service-1080');
  assert.deepEqual(result.untried, ['service-default']);
});

test('every start refused or silent ends with a named fault, an untouched headset and no file', async t => {
  const refused = new StandInCapture();
  for (const action of ['start-foreground-service', 'startservice']) refused.refuse.add(action);
  const first = await probe(t, refused);
  assert.equal(first.result.fault, 'No start command made the headset record');
  assert.deepEqual(first.result.attempts.map(attempt => attempt.id), ['foreground-1080', 'service-1080', 'service-default']);
  assert.equal(refused.files.size, 0);
  assert.equal(STOP_CALLS(refused), 0, 'nothing was started, so nothing is stopped');

  const silent = new StandInCapture();
  silent.silent = true;
  const second = await probe(t, silent, { confirmMs: 3000 });
  assert.equal(second.result.fault, 'No start command made the headset record');
  assert.ok(second.result.attempts.every(attempt => /no recording after 3 s$/.test(attempt.answer) && !attempt.started));
  assert.equal(STOP_CALLS(silent), 3, 'each accepted start that never recorded is stopped');
  assert.equal(callsOf(silent, 'rm').length, 0);
});

test('a headset that is already recording, cannot say, has a new file of someone else, or lacks the capture service is left alone', async t => {
  const busy = new StandInCapture();
  busy.recording = true;
  assert.match((await probe(t, busy)).result.fault!, /already recording; nothing was started or stopped/);
  assert.equal(callsOf(busy, 'START_INTERNAL').length + STOP_CALLS(busy), 0);
  const unsure = new StandInCapture();
  unsure.unreadable = true;
  assert.match((await probe(t, unsure)).result.fault!, /did not report whether it was recording; nothing was started or stopped/);
  assert.equal(callsOf(unsure, 'START_INTERNAL').length, 0);
  const missing = new StandInCapture();
  missing.installed = false;
  assert.match((await probe(t, missing)).result.fault!, /not installed/);

  // Another capture's file shows up between the first listing and the start: nothing is started, stopped or removed.
  const shared = new StandInCapture();
  let lists = 0;
  const run = shared.run;
  shared.run = async args => { const reply = await run(args); if (args.includes('ls') && ++lists === 1) shared.files.set('Video-theirs.mp4', mp4({ seconds: 3 })); return reply; };
  const { result } = await probe(t, shared);
  assert.match(result.fault!, /appeared before the probe started/);
  assert.equal(callsOf(shared, 'START_INTERNAL').length + STOP_CALLS(shared) + callsOf(shared, 'rm').length, 0);
  assert.deepEqual([...shared.files.keys()], ['Video-theirs.mp4']);
});

test('a file that appears outside the probe\'s own recording is named and left alone', async t => {
  const quest = new StandInCapture();
  quest.pullAdds = 'Video-someone-else.mp4';
  const { result } = await probe(t, quest);
  assert.deepEqual(result.ambiguous, ['Video-someone-else.mp4']);
  assert.equal(result.files.length, 1);
  assert.ok(quest.files.has('Video-someone-else.mp4'));
  assert.deepEqual(callsOf(quest, 'rm').length, 1, 'only the probe\'s own clip was removed');
});

test('a clip that ends at its cap ends itself; clips are counted by file, so a second file is a rollover and one file is not', async t => {
  const capped = new StandInCapture();
  capped.capMs = 180_000; capped.clip = { seconds: 180 };
  const { result } = await probe(t, capped, { end: { kind: 'cap', waitMs: 195_000 } });
  assert.equal(result.endedBy, 'itself');
  assert.equal(result.rollover, false);
  assert.ok(result.recordedMs! >= 180_000 && result.recordedMs! <= 182_000, String(result.recordedMs));
  assert.equal(STOP_CALLS(capped), 0, 'the service ended it, so no Stop was sent');
  assert.equal(result.files[0].clip?.durationMs, 180_000);

  const rolling = new StandInCapture();
  rolling.capMs = 180_000; rolling.rollover = true; rolling.clip = { seconds: 180 };
  const second = await probe(t, rolling, { end: { kind: 'cap', waitMs: 195_000 } });
  assert.equal(second.result.rollover, true);
  assert.equal(second.result.files.length, 2);
  assert.ok(second.result.files.every(file => file.removed));
  assert.equal(STOP_CALLS(rolling), 1, 'the second clip the probe saw running is stopped');

  const never = new StandInCapture();
  const open = await probe(t, never, { end: { kind: 'cap', waitMs: 20_000 } });
  assert.equal(open.result.endedBy, 'stop', 'a clip still running after the wait is stopped, not left recording');
});

test('the call\'s budget shortens the recording so recording, Stop, settle and copy all fit', async t => {
  const quest = new StandInCapture();
  const { result } = await probe(t, quest, { end: { kind: 'cap', waitMs: 195_000 }, budgetMs: 60_000 });
  assert.equal(result.truncated, true);
  assert.ok(result.recordedMs! <= 60_000 - 20_000 - 20_000 - 5000 + 2000, String(result.recordedMs));
});

test('Stop sent just before the cap keeps a readable clip', async t => {
  const quest = new StandInCapture();
  quest.capMs = 180_000; quest.clip = { seconds: 177 };
  const { result } = await probe(t, quest, { end: { kind: 'stop', afterMs: 177_000 } });
  assert.equal(result.endedBy, 'stop');
  assert.equal(result.files[0].clip?.playable, true);
  assert.equal(result.fault, undefined);
});

test('a refused Stop, a file that never stops growing and an unplayable file are never removed from the headset', async t => {
  const refusing = new StandInCapture();
  refusing.stopRefused = true;
  const first = await probe(t, refusing);
  assert.equal(first.result.fault, 'The headset kept recording after Stop');
  assert.equal(callsOf(refusing, 'rm').length, 0);
  assert.equal(refusing.files.size, 1);
  assert.deepEqual(first.result.kept, [first.result.files[0].name]);

  const growing = new StandInCapture();
  growing.growing = true;
  const second = await probe(t, growing, { settleMs: 5000 });
  assert.ok(second.result.stopMs! >= 5000, 'the wait for a steady file is bounded, not endless');
  assert.equal(second.result.files[0].removed, false);
  assert.match(second.result.fault!, /not confirmed finished/);
  assert.equal(growing.files.size, 1);

  const broken = new StandInCapture();
  broken.clip = { noMoov: true };
  const cut = await probe(t, broken);
  assert.equal(cut.result.files[0].clip?.playable, false);
  assert.match(cut.result.files[0].clip!.problem!, /holds media but no movie header/);
  assert.equal(cut.result.files[0].removed, false);
  assert.equal(broken.files.size, 1);
});

test('a clip that cannot be copied stays on the headset and is named', async t => {
  const quest = new StandInCapture();
  quest.pullFails = true;
  const { result } = await probe(t, quest);
  assert.equal(result.files[0].pulled, false);
  assert.match(result.files[0].problem!, /could not be copied \(exit 1: adb: error: failed to copy\)/);
  assert.equal(quest.files.size, 1);
  assert.equal(callsOf(quest, 'rm').length, 0);
  assert.deepEqual(result.kept, [result.files[0].name]);
});

test('a test that ends mid-recording stops only its own recording and leaves every clip on the headset', async t => {
  const quest = new StandInCapture();
  const ended = new AbortController();
  const { result } = await probe(t, quest, { signal: ended.signal, sleep: async ms => { await quest.sleep(ms); if (quest.now > 3000) ended.abort(); } });
  assert.equal(result.aborted, true);
  assert.equal(STOP_CALLS(quest), 1);
  assert.equal(callsOf(quest, 'pull').length + callsOf(quest, 'rm').length, 0);
  assert.equal(quest.files.size, 1);
  assert.deepEqual(result.kept, [result.files[0].name]);
});

test('a link dropped mid-recording is logged as seen down and back, and a lost link is never claimed removed', async t => {
  const back = new StandInCapture();
  back.clip = { seconds: 10 };
  const loss = { afterMs: 3000, waitMs: 30_000, drop: async () => { back.linkLost = true; }, down: async () => back.linkLost, restore: async () => { back.linkLost = false; return true; } };
  const { result } = await probe(t, back, { loss, end: { kind: 'stop', afterMs: 10_000 } });
  assert.deepEqual([result.loss?.dropped, result.loss?.down, result.loss?.back, result.loss?.recordingAfter], [true, true, true, true]);
  assert.equal(result.files[0].clip?.playable, true);

  const unseen = new StandInCapture();
  const quiet = { afterMs: 3000, waitMs: 30_000, drop: async () => {}, down: async () => unseen.linkLost, restore: async () => true };
  assert.equal((await probe(t, unseen, { loss: quiet, end: { kind: 'stop', afterMs: 6000 } })).result.loss?.down, false, 'a drop request that did nothing is not a seen drop');

  const gone = new StandInCapture();
  const lost = { afterMs: 3000, waitMs: 30_000, drop: async () => { gone.linkLost = true; }, down, restore: async () => false };
  const second = await probe(t, gone, { loss: lost, end: { kind: 'stop', afterMs: 10_000 } });
  assert.equal(second.result.endedBy, 'lost');
  assert.equal(second.result.loss?.back, false);
  assert.match(second.result.fault!, /did not come back.*left on the headset/);
  assert.deepEqual([second.result.files[0].pulled, second.result.files[0].removed], [false, false]);
});

test('a link that drops by itself is seen as lost, with the clip left on the headset', async t => {
  const quest = new StandInCapture();
  quest.loseAtMs = 4000;
  const { result } = await probe(t, quest);
  assert.deepEqual([result.endedBy, result.linkLost], ['lost', true]);
  assert.match(result.fault!, /lost during the recording.*left on the headset/);
  assert.equal(callsOf(quest, 'rm').length, 0);
});

test('the readings keep only fixed words: the serial and any address are left out of a headset answer', () => {
  assert.equal(brief({ code: 1, stdout: '', stderr: 'device 192.168.1.42:5555 not found\r\n* daemon started successfully' }, 'Q1'), 'exit 1: device an address not found');
  assert.equal(brief({ code: -1, stdout: '', stderr: '', transportFailure: 'timeout' }, 'Q1'), 'adb timed out');
  assert.equal(brief({ code: 1, stdout: 'Q1 offline', stderr: '' }, 'Q1'), 'exit 1: the link offline');
  assert.equal(brief({ code: 0, stdout: 'x'.repeat(400), stderr: '' }, 'Q1').length, 'exit 0: '.length + 160);
});

test('the header of a clip says its size, rate, length, tracks and stereo tag', async t => {
  const directory = await temporaryDirectory(t, { prefix: 'video-clip' });
  const file = path.join(directory, 'clip.mp4');
  await writeFile(file, mp4({ width: 2880, height: 1440, fps: 72, seconds: 4, audio: true, stereo: 2 }));
  const clip = await readClip(file);
  assert.deepEqual([clip.width, clip.height, clip.fps, clip.durationMs, clip.stereo, clip.playable], [2880, 1440, 72, 4000, 'left-right', true]);
  assert.deepEqual(clip.tracks, ['video avc1', 'audio mp4a']);
  await writeFile(file, Buffer.from('not a video'));
  assert.equal((await readClip(file)).playable, false);
});

test('the probe route needs its own test\'s media folder and the run\'s link on the asked connection, and credits no playback without the shipped tools', async t => {
  const quest = new StandInCapture(), media = await temporaryDirectory(t, { prefix: 'video-route' }), labels: string[] = [];
  const port = { link: () => ({ adb: quest.run, serial: quest.serial }), media: async (label: string) => { labels.push(label); return media; }, tools: async () => null };
  const good = { connection: 'wifi', end: 'stop', afterMs: 1000, label: 'wifi-clip', budgetMs: 60_000 };
  await assert.rejects(runVideoProbe(port, { ...good, label: '../elsewhere' }), /Name the clip/);
  await assert.rejects(runVideoProbe(port, { ...good, connection: 'cable' }), /not on the cable link/);
  await assert.rejects(runVideoProbe(port, { ...good, connection: 'cable', loss: true }), /not on the cable link|Only the Wi-Fi link/);
  await assert.rejects(runVideoProbe(port, { ...good, afterMs: 5 }), /length is not valid/);
  await assert.rejects(runVideoProbe(port, { ...good, budgetMs: 5 }), /time budget is not valid/);
  await assert.rejects(runVideoProbe({ ...port, link: () => null }, good), /Start the app on the Quest first/);
  await assert.rejects(runVideoProbe({ ...port, link: () => ({ adb: null, serial: quest.serial }) }, good), /Start the app on the Quest first/);
  assert.deepEqual(labels, [], 'no folder is made for a call that is refused');
  const answer = await runVideoProbe(port, good);
  assert.deepEqual(labels, ['wifi-clip']);
  assert.equal(answer.tools, false);
  assert.equal(answer.files[0].clip?.playback, 'unverified');
});
