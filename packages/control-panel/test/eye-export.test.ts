// Intent: XR2-968 pc-capture, rebuilt in XR2-979's FFmpeg plan. Saving one eye re-encodes it with the `ffmpeg` shipped beside
// the display host, so the file holds no pixels of the other eye. The panel runs it as a one-shot program and trusts its exit
// and the file it wrote; a script stands in for it here, and the exact arguments are asserted. Debug Tests reads real eye
// colours from a real export.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { EyeExportError, exportEye, eyeArguments } from '../src/eye-export.ts';

async function standIn(t: TestContext, body: string) {
  const dir = await temporaryDirectory(t, { prefix: 'eye-export' });
  const script = path.join(dir, 'host.mjs');
  await fs.writeFile(script, `const out = process.argv.at(-1), arg = name => process.argv[process.argv.indexOf(name) + 1];\n${body}`);
  return { dir, request: { exe: process.execPath, prefix: [script], input: path.join(dir, 'in.mp4'), output: path.join(dir, 'out.mp4'), format: 'h264' as const, encoder: 'h264_nvenc', width: 320, height: 120 } };
}

test('the program is asked for one half of one input and one output, and its clean exit completes the export', async t => {
  const { request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(out, arg('-vf') + ':' + arg('-i'));`);
  await exportEye({ ...request, eye: 'right' });
  assert.equal(await fs.readFile(request.output, 'utf8'), `crop=iw/2:ih:iw/2:0,format=nv12:${request.input}`);
});

test('a clip with a cut-off tail is read from the pipe carrying its playable bytes, not from the file', () => {
  const base = { eye: 'left' as const, input: 'clip.mp4', output: 'eye.mp4', format: 'h264' as const, encoder: 'h264_nvenc', width: 320, height: 120 };
  assert.equal(eyeArguments({ ...base, bytes: 2000 })[eyeArguments({ ...base, bytes: 2000 }).indexOf('-i') + 1], 'pipe:0');
  assert.equal(eyeArguments(base)[eyeArguments(base).indexOf('-i') + 1], 'clip.mp4');
});

test('each eye is its own half, an HEVC eye keeps the hvc1 tag, and the rate follows the eye\'s size', () => {
  const base = { input: 'in.mp4', output: 'out.mp4', width: 3840, height: 1080 };
  const left = eyeArguments({ ...base, eye: 'left', format: 'hevc', encoder: 'hevc_nvenc' });
  assert.equal(left[left.indexOf('-vf') + 1], 'crop=iw/2:ih:0:0,format=nv12');
  assert.deepEqual(left.slice(left.indexOf('-tag:v'), left.indexOf('-tag:v') + 2), ['-tag:v', 'hvc1']);
  // 1920 x 1080 at 30 fps and 0.10 bits per pixel: 6.2208 Mb/s.
  assert.equal(left[left.indexOf('-b:v') + 1], '6220800');
  assert.equal(left.at(-1), 'out.mp4');
  assert.equal(eyeArguments({ ...base, eye: 'right', format: 'h264', encoder: 'h264_nvenc' }).includes('-tag:v'), false);
});

test('the reason the program gives is the reason the person reads, and an exit with no file is a failure', async t => {
  const refused = await standIn(t, `console.error('Warning: first line'); console.error('No H.264 encoder is available on this PC.'); process.exit(1);`);
  await assert.rejects(exportEye({ ...refused.request, eye: 'left' }), (error: unknown) => error instanceof EyeExportError && error.message === 'No H.264 encoder is available on this PC.');
  const silent = await standIn(t, `process.exit(0);`);
  await assert.rejects(exportEye({ ...silent.request, eye: 'left' }), (error: unknown) => error instanceof EyeExportError && error.message === 'The export did not finish');
  const noProgram = await standIn(t, ``);
  await assert.rejects(exportEye({ ...noProgram.request, exe: path.join(noProgram.dir, 'missing.exe'), eye: 'left' }), /could not start/);
});

test('an aborted export stops the program and one that never ends is stopped at the time limit', async t => {
  const { dir, request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(out + '.pid', String(process.pid));
    setInterval(() => {}, 1000);`);
  const cancel = new AbortController();
  const running = exportEye({ ...request, eye: 'left', signal: cancel.signal });
  const pidFile = request.output + '.pid';
  for (let waited = 0; waited < 5000; waited += 20) { if (await fs.stat(pidFile).catch(() => null)) break; await new Promise(resolve => setTimeout(resolve, 20)); }
  const pid = Number(await fs.readFile(pidFile, 'utf8'));
  cancel.abort();
  await assert.rejects(running, /cancelled/);
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (let waited = 0; alive() && waited < 5000; waited += 20) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(alive(), false, 'the host process is gone');
  await assert.rejects(exportEye({ ...request, eye: 'left', timeoutMs: 300 }), /took too long/);
  await fs.rm(dir, { recursive: true, force: true });
});

// Intent: XR2-979 review finding stream-eye-download. The caller removes the output after the rejection, so the rejection
// comes only once the program has ended and let go of it; a request already cancelled never starts the program.
test('a cancelled export rejects only after the host process has ended, and one cancelled before it began never starts it', async t => {
  const { request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(out + '.pid', String(process.pid));
    setInterval(() => {}, 1000);`);
  const cancel = new AbortController();
  const running = exportEye({ ...request, eye: 'left', signal: cancel.signal });
  const pidFile = request.output + '.pid';
  for (let waited = 0; waited < 5000; waited += 20) { if (await fs.stat(pidFile).catch(() => null)) break; await new Promise(resolve => setTimeout(resolve, 20)); }
  const pid = Number(await fs.readFile(pidFile, 'utf8'));
  cancel.abort();
  await assert.rejects(running, /cancelled/);
  assert.throws(() => process.kill(pid, 0), 'the process is already gone when the rejection arrives');
  await fs.rm(pidFile);
  const early = new AbortController();
  early.abort();
  await assert.rejects(exportEye({ ...request, eye: 'left', signal: early.signal }), /cancelled/);
  assert.equal(await fs.stat(pidFile).catch(() => null), null, 'the program was never started');
});

// Intent: XR2-979 review finding stream-eye-download. A program that could not be killed is not an exit: the export answers after
// a grace so the download never hangs, but its output stays held (`closed`) until the program really exits.
test('a program that cannot be stopped is answered after a grace and its output is released only when it exits', async t => {
  const { request } = await standIn(t, ``);
  const child = Object.assign(new EventEmitter(), { pid: 4242, stderr: new PassThrough(), kill: () => { setTimeout(() => child.emit('error', new Error('kill EPERM')), 5); return false; } });
  const cancel = new AbortController();
  let settled = false, exited = false;
  const running = exportEye({ ...request, eye: 'left', signal: cancel.signal, killGraceMs: 150, spawn: (() => child) as never }).finally(() => { settled = true; });
  const failure = running.catch(error => error as EyeExportError);
  cancel.abort();
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(settled, false, 'a failed kill is not an exit, and the grace has not run out');
  const error = await failure;
  assert.ok(error instanceof EyeExportError && /could not be stopped|cancelled/.test(error.message));
  void error.closed.then(() => { exited = true; });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(exited, false, 'the output is still held while the program lives');
  child.emit('close', 0);
  await error.closed;
});

test('an output that passes its byte budget stops the host, and one inside it is left to finish', async t => {
  const growing = await standIn(t, `
    const { writeFileSync, appendFileSync } = await import('node:fs');
    writeFileSync(out, '');
    writeFileSync(out + '.pid', String(process.pid));
    setInterval(() => appendFileSync(out, Buffer.alloc(4096)), 10);`);
  await assert.rejects(exportEye({ ...growing.request, eye: 'left', maxBytes: 20_000, pollMs: 20 }), /grew past the free space/);
  const pid = Number(await fs.readFile(growing.request.output + '.pid', 'utf8'));
  assert.throws(() => process.kill(pid, 0), 'the host has exited when the rejection arrives');
  const small = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(out, Buffer.alloc(1000));
    await new Promise(resolve => setTimeout(resolve, 120));`);
  await exportEye({ ...small.request, eye: 'left', maxBytes: 20_000, pollMs: 20 });
});

// Intent: XR2-979 review finding stream-eye-download. An export that passes its budget and ends between two polls is still refused at the end.
test('an export that passes its budget and finishes between two polls is refused', async t => {
  const fast = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(out, Buffer.alloc(30000));`);
  await assert.rejects(exportEye({ ...fast.request, eye: 'left', maxBytes: 20_000, pollMs: 60_000 }), /grew past the free space/);
});

// Intent: XR2-979 review finding serve-and-export-one-playable-clip. A clip cut off inside a fragment saves each eye from the same
// bytes the viewer plays: both exports decode in the shipped H.264 (Media Foundation's encoder, which every Windows PC has), are half
// the width, are the colour of their own eye a second in, and leave the source as it was.
const REAL_FFMPEG = path.resolve(import.meta.dirname, '..', '..', '..', '.cache', 'native-deps', 'ffmpeg', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
test('each eye of a clip with a cut-off tail is exported from its playable bytes and is its own colour', { skip: !existsSync(REAL_FFMPEG) }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'eye-real' }), source = path.join(root, 'clip.mp4'), clean = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-tagged.mp4');
  await fs.copyFile(clean, source);
  await fs.appendFile(source, Buffer.concat([Buffer.from([0, 0, 19, 136]), Buffer.from('moof'), Buffer.alloc(40)]));
  const bytes = (await fs.stat(clean)).size, before = createHash('sha256').update(await fs.readFile(source)).digest('hex'), seen: Record<string, number[]> = {};
  for (const eye of ['left', 'right'] as const) {
    const output = path.join(root, `${eye}.mp4`);
    await exportEye({ exe: REAL_FFMPEG, input: source, bytes, output, eye, format: 'h264', encoder: 'h264_mf', width: 320, height: 120 });
    const frame = spawnSync(REAL_FFMPEG, ['-v', 'error', '-ss', '1', '-i', output, '-frames:v', '1', '-vf', 'scale=2:2', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { windowsHide: true });
    const size = spawnSync(REAL_FFMPEG, ['-hide_banner', '-i', output], { encoding: 'utf8', windowsHide: true }).stderr.match(/(\d+)x(\d+)/g)?.find(text => text.endsWith('x120'));
    assert.equal(size, '160x120', `${eye} eye is half the width`);
    assert.match(spawnSync(REAL_FFMPEG, ['-hide_banner', '-i', output], { encoding: 'utf8', windowsHide: true }).stderr, /Video: h264/);
    seen[eye] = [...frame.stdout.subarray(0, 3)];
  }
  assert.ok(seen.left[0] > 200 && seen.left[2] < 60, 'the left eye is red');
  assert.ok(seen.right[2] > 200 && seen.right[0] < 60, 'the right eye is blue');
  assert.equal(createHash('sha256').update(await fs.readFile(source)).digest('hex'), before, 'the source is unchanged');
});

// Intent (XR2-979 review, serve-and-export-one-playable-clip): a source that cannot be read to its end never leaves a shortened eye
// as a finished export, even when the program ends cleanly at the early end of its input.
test('a clip that cannot be read to its end fails the export though the program exits cleanly', async t => {
  const { request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    process.stdin.resume();
    process.stdin.on('close', () => { writeFileSync(out, 'short'); });`);
  await assert.rejects(exportEye({ ...request, eye: 'left', bytes: 100 }), /could not be read/);
  await fs.writeFile(request.input, Buffer.alloc(100));
  await exportEye({ ...request, eye: 'left', bytes: 100 });
  assert.equal(await fs.readFile(request.output, 'utf8'), 'short');
});

// Intent (XR2-979 review, serve-and-export-one-playable-clip): the export reads exactly the playable prefix the viewer plays; a file that ends sooner fails it.
test('a file shorter than its playable part fails the export', async t => {
  const { request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    process.stdin.resume();
    process.stdin.on('close', () => { writeFileSync(out, 'short'); });`);
  await fs.writeFile(request.input, Buffer.alloc(100));
  await assert.rejects(exportEye({ ...request, eye: 'left', bytes: 200 }), /could not be read/);
});

// Intent (XR2-979 review, both-eye-exports-read-the-whole-input): a program that exits cleanly without reading its input never leaves a finished eye.
test('a program that exits cleanly before reading the whole clip fails the export', async t => {
  const { request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(out, 'short');
    process.exit(0);`);
  await fs.writeFile(request.input, Buffer.alloc(8 << 20));
  await assert.rejects(exportEye({ ...request, eye: 'left', bytes: 8 << 20 }), /did not read the whole video/);
});
