// The Quest video probe against a stand-in capture service: no real Quest was used, and the stand-in MP4 holds dummy media bytes.
// It shows simulated command order and the probe's own rules (what it may start, stop and copy, and that it
// deletes nothing); it cannot show real transport or firmware behavior, playable footage, passthrough, which eye a clip holds,
// or the absence of a prompt.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { runVideoProbe } from '../src/headset-video-route.ts';
import { brief, probeVideo, type ProbeOptions } from '../src/headset-video-probe.ts';
import { dummyClip, StandInCapture } from './fixtures/stand-in-capture.ts';

const callsOf = (quest: StandInCapture, word: string) => quest.calls.flatMap((call, index) => call.includes(word) ? [index] : []);
const stops = (quest: StandInCapture) => callsOf(quest, 'STOP_INTERNAL_CAPTURE_TO_DISK').length;
const starts = (quest: StandInCapture) => callsOf(quest, 'START_INTERNAL_CAPTURE_TO_DISK').length;
/** Nothing on the headset is ever deleted: no call removes a file. */
const deleted = (quest: StandInCapture) => quest.calls.filter(call => ['rm', 'delete', 'unlink'].some(word => call.includes(word)));
async function probe(t: test.TestContext, quest: StandInCapture, extra: Partial<ProbeOptions> = {}) {
  const directory = await temporaryDirectory(t, { prefix: 'video-probe' });
  const result = await probeVideo({ run: quest.run, serial: quest.serial, directory, afterMs: 8000, now: quest.clock, sleep: quest.sleep, ...extra });
  return { result, directory };
}

test('the first start command that records is used; its clip is copied only after Stop and the original stays on the headset', async t => {
  const quest = new StandInCapture();
  quest.files.set('Video-earlier.mp4', dummyClip());
  const { result, directory } = await probe(t, quest);
  assert.equal(result.fault, undefined);
  assert.deepEqual(result.attempts.map(attempt => attempt.id), ['foreground-1080']);
  assert.match(result.attempts[0].source, /metavr CLI/);
  assert.deepEqual(result.untried, ['service-1080', 'service-default']);
  assert.deepEqual([result.used, result.endedBy], ['foreground-1080', 'stop']);
  assert.deepEqual(result.device, { model: 'Meta Quest 3', build: 'TQ3A.230901.001' });
  const [file] = result.files;
  assert.equal(result.files.length, 1);
  assert.equal(file.pulled, true);
  assert.ok(existsSync(path.join(directory, file.name)));
  assert.deepEqual([...quest.files.keys()].sort(), [file.name, 'Video-earlier.mp4'].sort(), 'both clips are still on the headset');
  assert.equal(deleted(quest).length, 0);
  const [start] = callsOf(quest, 'START_INTERNAL_CAPTURE_TO_DISK'), [stop] = callsOf(quest, 'STOP_INTERNAL_CAPTURE_TO_DISK'), [pull] = callsOf(quest, 'pull');
  assert.ok(start < stop && stop < pull, `order was ${[start, stop, pull]}`);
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

test('every start refused ends with a named fault, an untouched headset and no Stop', async t => {
  const quest = new StandInCapture();
  for (const action of ['start-foreground-service', 'startservice']) quest.refuse.add(action);
  const { result } = await probe(t, quest);
  assert.equal(result.fault, 'No start command made the headset record');
  assert.deepEqual(result.attempts.map(attempt => attempt.id), ['foreground-1080', 'service-1080', 'service-default']);
  assert.equal(quest.files.size, 0);
  assert.equal(stops(quest), 0, 'nothing was started, so nothing is stopped');
});

test('an accepted start that is never seen recording gets no Stop and no second command', async t => {
  const quest = new StandInCapture();
  quest.silent = true;
  const { result } = await probe(t, quest);
  assert.match(result.fault!, /no recording was seen; no Stop was sent/);
  assert.equal(result.attempts.length, 1);
  assert.match(result.attempts[0].answer, /no Stop was sent/);
  assert.equal(starts(quest), 1);
  assert.equal(stops(quest), 0);
});

test('a recorder that is busy, unreadable or says anything but 0, a new file of someone else, or no capture service leaves the headset alone', async t => {
  const busy = new StandInCapture();
  busy.recording = true;
  assert.match((await probe(t, busy)).result.fault!, /already recording/);
  for (const text of ['', 'true', '2']) {
    const odd = new StandInCapture();
    odd.propertyText = text;
    assert.match((await probe(t, odd)).result.fault!, /did not say whether it was recording/, `property text ${JSON.stringify(text)}`);
    assert.equal(starts(odd) + stops(odd), 0);
  }
  const unreadable = new StandInCapture();
  unreadable.unreadable = true;
  const none = await probe(t, unreadable);
  assert.match(none.result.fault!, /did not say whether it was recording/);
  assert.equal(starts(unreadable) + stops(unreadable), 0);
  assert.equal(none.result.recorder, 'unreadable');
  assert.equal(none.result.attempts.length, 0);

  const pending = new StandInCapture();
  let first = true;
  const list = pending.run;
  pending.run = async args => { const reply = await list(args); if (first && args.includes('ls')) { first = false; pending.files.set('Video-theirs.mp4', dummyClip()); } return reply; };
  assert.match((await probe(t, pending)).result.fault!, /appeared before the probe started/);
  assert.equal(starts(pending) + stops(pending), 0);

  const missing = new StandInCapture();
  missing.installed = false;
  assert.match((await probe(t, missing)).result.fault!, /not installed/);
  assert.equal(missing.files.size, 0);
});

test('a file that another capture adds is named and left alone, never copied', async t => {
  const quest = new StandInCapture();
  quest.pullAdds = 'Video-someone-else.mp4';
  const { result, directory } = await probe(t, quest);
  assert.deepEqual(result.ambiguous, ['Video-someone-else.mp4']);
  assert.equal(result.files.length, 1);
  assert.ok(!existsSync(path.join(directory, 'Video-someone-else.mp4')));
  assert.equal(deleted(quest).length, 0);
});

test('more than one new file is never guessed between: nothing is copied and every name is left alone', async t => {
  const quest = new StandInCapture();
  quest.startAddsFile = true;
  const { result } = await probe(t, quest);
  assert.match(result.fault!, /More than one new video file/);
  assert.equal(stops(quest), 0, 'two names do not tell which recording is ours, so none is stopped');
  assert.equal(result.unresolved, true);
  assert.equal(callsOf(quest, 'pull').length, 0);
  assert.equal(result.ambiguous!.length, 2);
  assert.equal(deleted(quest).length, 0);
});

test('a start whose reply never arrived is unresolved: no Stop, no copy and no other candidate, even though the recorder reads 1', async t => {
  const quest = new StandInCapture();
  quest.startTimesOut = true;
  const { result } = await probe(t, quest);
  assert.equal(starts(quest), 1, 'no second start command while the first may still be recording');
  assert.equal(stops(quest), 0, 'the recorder flag is global, so it does not make the recording ours');
  assert.equal(callsOf(quest, 'pull').length, 0);
  assert.equal(result.unresolved, true);
  assert.match(result.fault!, /got no reply/);
  assert.equal(quest.recording, true, 'left as it was');

  const unseen = new StandInCapture();
  unseen.startTimesOut = true; unseen.silent = true;
  const none = await probe(t, unseen);
  assert.equal(starts(unseen), 1, 'an uncertain start is not followed by another candidate');
  assert.equal(stops(unseen), 0, 'and is not stopped, since no recording was seen');
  assert.equal(callsOf(unseen, 'pull').length, 0);
  assert.ok(none.result.fault);
});

test('a folder listing that fails while the clip is being tied to the recording leaves it unstopped and uncopied', async t => {
  const quest = new StandInCapture();
  quest.listFailsAt = 3;
  const { result } = await probe(t, quest);
  assert.match(result.fault!, /could not list its video folder/);
  assert.equal(stops(quest), 0);
  assert.equal(callsOf(quest, 'pull').length, 0);
  assert.equal(result.unresolved, true);

  const late = new StandInCapture();
  late.listFailsAt = 7;
  const after = await probe(t, late, { afterMs: 3000 });
  assert.equal(callsOf(late, 'pull').length, 0, 'a listing that fails before the copy stops the copy');
  assert.equal(after.result.unresolved, true);
});

test('Stop is sent only while this run\'s own single new file is growing: a recording someone else starts, or a file that stopped growing, is left running', async t => {
  const other = new StandInCapture();
  other.silent = true;
  const { result } = await probe(t, other, { sleep: async ms => { await other.sleep(ms); if (other.now >= 1000) other.recording = true; } });
  assert.equal(stops(other), 0, 'a recorder that reads 1 with no file of ours is not ours');
  assert.equal(result.unresolved, true);
  assert.match(result.fault!, /a recording may still be on/);
  assert.equal(other.recording, true);

  const frozen = new StandInCapture();
  const second = await probe(t, frozen, { sleep: async ms => { await frozen.sleep(ms); if (frozen.now >= 2000) frozen.frozen = true; } });
  assert.equal(stops(frozen), 0, 'a file that is not growing just before Stop is not shown to be ours');
  assert.match(second.result.fault!, /not shown growing just before Stop/);
  assert.equal(callsOf(frozen, 'pull').length, 0);
});

test('a failed size read is no size: an unchanged file after it is not growth, and nothing is sent once the cleanup cutoff has passed', async t => {
  const flaky = new StandInCapture();
  let armed = false;
  const { result } = await probe(t, flaky, { sleep: async ms => { await flaky.sleep(ms); if (flaky.now >= 2000) flaky.frozen = true; if (flaky.now >= 8000 && !armed) { armed = true; flaky.statFailsNext = true; } } });
  assert.equal(stops(flaky), 0, 'a failed read followed by the same size is not growth');
  assert.equal(result.unresolved, true);

  const late = new StandInCapture(), cutoff = new AbortController();
  let sent = 0;
  const { result: after } = await probe(t, late, { cutoff: () => cutoff.signal, sleep: async ms => { await late.sleep(ms); if (late.now >= 8000 && !cutoff.signal.aborted) { cutoff.abort(); sent = late.calls.length; } } });
  assert.equal(late.calls.length, sent, 'no command reaches the headset after the cutoff');
  assert.equal(stops(late), 0);
  assert.equal(after.unresolved, true);
});

test('a Stop the service refuses is reported apart from a recorder that then went idle on its own', async t => {
  const quest = new StandInCapture();
  quest.stopErrors = true;
  const { result } = await probe(t, quest, { sleep: async ms => { await quest.sleep(ms); if (stops(quest) > 0) quest.recording = false; } });
  assert.equal(stops(quest), 1);
  assert.match(result.stopAnswer!, /Permission Denial/);
  assert.equal(result.endedBy, 'idle', 'an idle recorder after a refused Stop is not credited to Stop');
  assert.equal(result.files[0].pulled, false, 'a refused Stop leaves the clip uncopied');
});

test('the ending says Stop only once the recorder read off, and a copy is named only when it is on disk', async t => {
  const refused = new StandInCapture();
  refused.stopRefused = true;
  assert.equal((await probe(t, refused)).result.endedBy, 'unconfirmed');
  assert.equal((await probe(t, new StandInCapture())).result.endedBy, 'stop');

  const missing = new StandInCapture();
  missing.pullWritesNothing = true;
  const { result } = await probe(t, missing);
  assert.equal(result.files[0].pulled, false);
  assert.equal(result.files[0].path, undefined);
  assert.match(result.files[0].problem!, /copy is missing/);
});

test('a refused Stop and a file that never stops growing are never copied or deleted and are named', async t => {
  const refusing = new StandInCapture();
  refusing.stopRefused = true;
  const first = await probe(t, refusing);
  assert.equal(first.result.fault, 'The headset kept recording after Stop');
  assert.equal(first.result.files[0].pulled, false, 'an unfinished clip is not copied');
  assert.equal(deleted(refusing).length, 0);

  const growing = new StandInCapture();
  growing.growing = true;
  const second = await probe(t, growing, { settleMs: 5000 });
  assert.ok(second.result.stopMs! >= 5000, 'the wait for a steady file is bounded, not endless');
  assert.match(second.result.fault!, /not confirmed finished/);
  assert.equal(second.result.files[0].pulled, false);
  assert.equal(callsOf(growing, 'pull').length, 0);
});

test('a clip that cannot be copied is named and the original stays', async t => {
  const quest = new StandInCapture();
  quest.pullFails = true;
  const { result } = await probe(t, quest);
  assert.equal(result.files[0].pulled, false);
  assert.match(result.files[0].problem!, /could not be copied/);
  assert.equal(quest.files.size, 1);
  assert.equal(deleted(quest).length, 0);
});

test('a test that ends mid-recording stops only its own recording, copies nothing and leaves the clip', async t => {
  const quest = new StandInCapture(), ended = new AbortController();
  const { result } = await probe(t, quest, { afterMs: 60_000, signal: ended.signal, sleep: async ms => { await quest.sleep(ms); if (quest.now >= 3000) ended.abort(); } });
  assert.equal(result.endedBy, 'aborted');
  assert.match(result.fault!, /test ended during the recording/);
  assert.equal(stops(quest), 1);
  assert.match(result.fault!, /the recorder read as off/);
  assert.equal(callsOf(quest, 'pull').length, 0);
  assert.equal(quest.files.size, 1);
  assert.equal(result.files[0].pulled, false);
  assert.equal(deleted(quest).length, 0);

  const stuck = new StandInCapture(), halted = new AbortController();
  stuck.stopRefused = true;
  const unconfirmed = await probe(t, stuck, { afterMs: 60_000, signal: halted.signal, sleep: async ms => { await stuck.sleep(ms); if (stuck.now >= 3000) halted.abort(); } });
  assert.match(unconfirmed.result.fault!, /recorder was not confirmed stopped/);

  const early = new StandInCapture(), over = new AbortController();
  over.abort();
  const none = await probe(t, early, { signal: over.signal });
  assert.equal(none.result.fault, 'The test ended before a recording began');
  assert.equal(starts(early) + stops(early), 0);
});

test('a recorder that turns unreadable mid-recording is not stopped and its clip is not copied', async t => {
  const quest = new StandInCapture();
  const { result } = await probe(t, quest, { sleep: async ms => { await quest.sleep(ms); if (quest.now >= 2000) quest.unreadable = true; } });
  assert.equal(result.endedBy, 'lost');
  assert.match(result.fault!, /could not be read during the recording/);
  assert.equal(stops(quest), 0);
  assert.equal(callsOf(quest, 'pull').length, 0);
});

test('the readings keep only fixed words: the serial and any address are left out of a headset answer', () => {
  assert.equal(brief({ code: 1, stdout: '', stderr: 'device 192.168.1.42:5555 not found\r\n* daemon started successfully' }, 'Q1'), 'exit 1: device an address not found');
  assert.equal(brief({ code: -1, stdout: '', stderr: '', transportFailure: 'timeout' }, 'Q1'), 'adb timed out');
  assert.equal(brief({ code: 1, stdout: 'Q1 offline', stderr: '' }, 'Q1'), 'exit 1: the link offline');
  assert.equal(brief({ code: 0, stdout: 'x'.repeat(400), stderr: '' }, 'Q1').length, 'exit 0: '.length + 160);
});

test('the probe route needs its own test\'s media folder and the run\'s link on the asked connection, and credits no playback without the shipped tools', async t => {
  const quest = new StandInCapture(), media = await temporaryDirectory(t, { prefix: 'video-route' }), labels: string[] = [];
  const port = { link: () => ({ adb: quest.run, serial: quest.serial }), media: async (label: string) => { labels.push(label); return media; }, tools: async () => null };
  const good = { connection: 'wifi', afterMs: 1000, label: 'wifi-clip' };
  await assert.rejects(runVideoProbe(port, { ...good, label: '../elsewhere' }), /Name the clip/);
  await assert.rejects(runVideoProbe(port, { ...good, connection: 'cable' }), /not on the cable link/);
  await assert.rejects(runVideoProbe(port, { ...good, afterMs: 5 }), /length is not valid/);
  await assert.rejects(runVideoProbe({ ...port, link: () => null }, good), /Start the app on the Quest first/);
  await assert.rejects(runVideoProbe({ ...port, link: () => ({ adb: null, serial: quest.serial }) }, good), /Start the app on the Quest first/);
  assert.deepEqual(labels, [], 'no folder is made for a call that is refused');
  const answer = await runVideoProbe(port, good);
  assert.deepEqual(labels, ['wifi-clip']);
  assert.equal(answer.tools, false);
  assert.equal(answer.files[0].clip?.playback, 'unverified');
  assert.equal(answer.folder, 'media/wifi-clip');
});

test('FFprobe that cannot start leaves the clip unverified, never failed', async t => {
  const quest = new StandInCapture(), media = await temporaryDirectory(t, { prefix: 'video-route' }), broken = await temporaryDirectory(t, { prefix: 'video-tools' });
  writeFileSync(path.join(broken, 'ffprobe.exe'), 'not a program'); writeFileSync(path.join(broken, 'ffmpeg.exe'), 'not a program');
  const port = { link: () => ({ adb: quest.run, serial: quest.serial }), media: async () => media, tools: async () => broken };
  const answer = await runVideoProbe(port, { connection: 'wifi', afterMs: 1000, label: 'wifi-clip' });
  assert.equal(answer.files[0].clip?.playback, 'unverified');
  assert.equal(answer.files[0].frame, undefined);
});

// The shipped tools are ffmpeg.exe and ffprobe.exe in the display host's folder; where a machine has a copy, the route's playback
// and frame steps run for real on a clip it makes. Without one the test is skipped, and the stand-in tests above still run.
const tools = (() => {
  const found = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], { encoding: 'utf8' }).stdout.split(/\r?\n/)[0]?.trim();
  return found && process.platform === 'win32' && existsSync(path.join(path.dirname(found), 'ffprobe.exe')) ? path.dirname(found) : null;
})();
test('with the shipped tools a real clip is measured, decoded and given a frame, and a file that is no video fails to play', { skip: !tools }, async t => {
  const made = path.join(await temporaryDirectory(t, { prefix: 'video-real' }), 'real.mp4');
  assert.equal(spawnSync(path.join(tools!, 'ffmpeg.exe'), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-t', '2', '-pix_fmt', 'yuv420p', made]).status, 0);
  const media = await temporaryDirectory(t, { prefix: 'video-route' }), quest = new StandInCapture();
  const port = { link: () => ({ adb: quest.run, serial: quest.serial }), media: async () => media, tools: async () => tools };
  quest.clip = readFileSync(made);
  const good = await runVideoProbe(port, { connection: 'wifi', afterMs: 1000, label: 'real-clip' });
  const [file] = good.files;
  assert.deepEqual([file.clip?.playback, file.clip?.width, file.clip?.height, file.clip?.fps, file.clip?.tracks], ['decoded', 320, 180, 10, ['video h264']]);
  assert.ok(file.frame && statSync(file.frame).size > 0, 'a frame was saved beside the clip');
  quest.files.clear(); quest.now = 0; quest.clip = dummyClip();
  const bad = await runVideoProbe(port, { connection: 'wifi', afterMs: 1000, label: 'not-a-video' });
  assert.equal(bad.files[0].clip?.playback, 'failed');
  assert.equal(bad.files[0].frame, undefined);
});
