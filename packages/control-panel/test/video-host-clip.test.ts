// Intent: XR2-979 review finding clip lifecycle. The panel holds one clip from its start request to the host's one terminal
// answer for that id, or the host process ending; a refused or cancelled opening, a repeated Stop, a Stop on a dead pipe and a
// slow shutdown never make it look closed while a writer may still run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { HostVideoClips } from '../src/host-video.ts';

function fixture() {
  const stdin = new PassThrough();
  const lines: string[] = [];
  stdin.on('data', chunk => lines.push(...String(chunk).split('\n').filter(Boolean)));
  const child = Object.assign(new EventEmitter(), { stdin, pid: 4242 });
  const clips = new HostVideoClips();
  const runner = { videoAnswered: (answer: Record<string, unknown>) => clips.answered(answer) };
  const idOf = () => /^v([0-9a-f]+),/.exec(lines.find(line => line.startsWith('v')) ?? '')![1];
  const settled = (promise: Promise<unknown>) => Promise.race([promise.then(() => true, () => true), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 25))]);
  return { runner, child, stdin, lines, idOf, settled, start: () => clips.start(child as never, 'C:/clips/a.mp4', 'h264', '3735928559:281474976710657') };
}

test('an opening the host refuses rejects with its reason, closes the clip and frees the slot', async () => {
  const { runner, idOf, start } = fixture();
  const clip = start();
  runner.videoAnswered({ id: idOf(), event: 'started', ok: false, reason: 'The page could not be converted for the video encoder.' });
  await assert.rejects(clip.opened, /could not be converted/);
  assert.equal((await clip.closed).ok, false);
  assert.doesNotThrow(() => start());
});

test('a clip stopped as soon as its first frame went in opens and closes from one stopped answer', async () => {
  const { runner, idOf, start } = fixture();
  const clip = start();
  runner.videoAnswered({ id: idOf(), event: 'stopped', ok: true, frames: 31, dropped: 2, durationMs: 1033, width: 1280, height: 360, stereo: false });
  assert.deepEqual(await clip.opened, { width: 1280, height: 360, stereo: false });
  assert.deepEqual(await clip.closed, { ok: true, frames: 31, dropped: 2, durationMs: 1033, width: 1280, height: 360, stereo: false });
});

test('a repeated Stop and an answer for another clip change nothing; only the clip\'s own terminal answer closes it', async () => {
  const { runner, idOf, lines, settled, start } = fixture();
  const clip = start();
  runner.videoAnswered({ id: idOf(), event: 'started', ok: true, width: 2560, height: 720, stereo: true });
  assert.equal((await clip.opened).height, 720);
  clip.stop(); clip.stop();
  runner.videoAnswered({ id: 'someotherclip', event: 'stopped', ok: true, frames: 5 });
  assert.equal(await settled(clip.closed), false);
  assert.throws(() => start(), /still being finished/);
  runner.videoAnswered({ id: idOf(), event: 'stopped', ok: true, frames: 120, durationMs: 4000, width: 2560, height: 720, stereo: true });
  assert.equal((await clip.closed).frames, 120);
  assert.equal(lines.filter(line => line.startsWith('x')).length, 2);
  clip.stop();
  assert.equal(lines.filter(line => line.startsWith('x')).length, 2, 'a closed clip is never written to again');
});

test('a Stop on a dead pipe leaves the clip open until the host process ends', async () => {
  const { runner, child, stdin, lines, idOf, settled, start } = fixture();
  const clip = start();
  runner.videoAnswered({ id: idOf(), event: 'started', ok: true, width: 1280, height: 360, stereo: false });
  await clip.opened;
  stdin.destroy();
  clip.stop();
  assert.equal(lines.some(line => line.startsWith('x')), false);
  assert.equal(await settled(clip.closed), false, 'no answer and no exit: the writer may still run');
  child.emit('close', 1);
  assert.deepEqual(await clip.closed, { ok: false, frames: 0, dropped: 0, durationMs: 0, width: 0, height: 0, stereo: false, reason: 'The app ended before the recording was stopped.' });
});

test('the host ending before a first frame rejects the opening and closes the clip', async () => {
  const { child, start } = fixture();
  const clip = start();
  child.emit('close', 1);
  await assert.rejects(clip.opened, /run ended before the video started/);
  assert.equal((await clip.closed).ok, false);
});

// Intent: XR2-979 FFmpeg plan: the start command carries the Recorder's video format ahead of the path, and a format the host
// does not know is refused before anything is written to it.
test('the start command names the format before the path, and an unknown format is never sent', async () => {
  const { lines, idOf, start, child, stdin } = fixture();
  start();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lines[0], `v${idOf()},h264,3735928559:281474976710657,C:/clips/a.mp4`);
  const other = fixture();
  assert.throws(() => new HostVideoClips().start(other.child as never, 'C:/clips/b.mp4', 'vp9' as never, '1:2'), /not known/);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(other.lines, []);
  void child; void stdin;
});
