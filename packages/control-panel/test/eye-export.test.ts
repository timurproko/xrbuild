// Intent: XR2-968 pc-capture. Saving one eye re-encodes it in the display host, so the file holds no pixels of the other
// eye. The panel runs the host as a one-shot program and trusts only its answer line; a script stands in for the host here,
// speaking the same `--export-eye` arguments and `@video` answer the native host-tests cover with real frames.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { EyeExportError, exportEye } from '../src/eye-export.ts';

async function standIn(t: TestContext, body: string) {
  const dir = await temporaryDirectory(t, { prefix: 'eye-export' });
  const script = path.join(dir, 'host.mjs');
  await fs.writeFile(script, `const flag = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3);\n${body}`);
  return { dir, request: { exe: process.execPath, prefix: [script], input: path.join(dir, 'in.mp4'), output: path.join(dir, 'out.mp4') } };
}

test('the host is asked for one eye of one input and one output, and its ok answer completes the export', async t => {
  const { request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(flag('export-out'), flag('export-eye') + ':' + flag('export-in'));
    console.log('@video ' + JSON.stringify({ event: 'exported', ok: true, reason: '' }));`);
  await exportEye({ ...request, eye: 'right' });
  assert.equal(await fs.readFile(request.output, 'utf8'), `right:${request.input}`);
});

test('the reason the host gives is the reason the person reads, and an unreadable answer is a failure', async t => {
  const refused = await standIn(t, `console.log('@video ' + JSON.stringify({ event: 'exported', ok: false, reason: 'No H.264 encoder is available on this PC.' })); process.exit(1);`);
  await assert.rejects(exportEye({ ...refused.request, eye: 'left' }), (error: unknown) => error instanceof EyeExportError && error.message === 'No H.264 encoder is available on this PC.');
  const silent = await standIn(t, `process.exit(0);`);
  await assert.rejects(exportEye({ ...silent.request, eye: 'left' }), (error: unknown) => error instanceof EyeExportError && error.message === 'The export did not finish');
  const noProgram = await standIn(t, ``);
  await assert.rejects(exportEye({ ...noProgram.request, exe: path.join(noProgram.dir, 'missing.exe'), eye: 'left' }), /could not start/);
});

test('an aborted export stops the host and a host that never answers is stopped at the time limit', async t => {
  const { dir, request } = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(flag('export-out') + '.pid', String(process.pid));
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
    writeFileSync(flag('export-out') + '.pid', String(process.pid));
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
  const child = Object.assign(new EventEmitter(), { pid: 4242, stdout: new PassThrough(), kill: () => { setTimeout(() => child.emit('error', new Error('kill EPERM')), 5); return false; } });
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
    writeFileSync(flag('export-out'), '');
    writeFileSync(flag('export-out') + '.pid', String(process.pid));
    setInterval(() => appendFileSync(flag('export-out'), Buffer.alloc(4096)), 10);`);
  await assert.rejects(exportEye({ ...growing.request, eye: 'left', maxBytes: 20_000, pollMs: 20 }), /grew past the free space/);
  const pid = Number(await fs.readFile(growing.request.output + '.pid', 'utf8'));
  assert.throws(() => process.kill(pid, 0), 'the host has exited when the rejection arrives');
  const small = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(flag('export-out'), Buffer.alloc(1000));
    await new Promise(resolve => setTimeout(resolve, 120));
    console.log('@video ' + JSON.stringify({ event: 'exported', ok: true, reason: '' }));`);
  await exportEye({ ...small.request, eye: 'left', maxBytes: 20_000, pollMs: 20 });
});

// Intent: XR2-979 review finding stream-eye-download. An export that passes its budget and ends between two polls is still refused at the end.
test('an export that passes its budget and finishes between two polls is refused', async t => {
  const fast = await standIn(t, `
    const { writeFileSync } = await import('node:fs');
    writeFileSync(flag('export-out'), Buffer.alloc(30000));
    console.log('@video ' + JSON.stringify({ event: 'exported', ok: true, reason: '' }));`);
  await assert.rejects(exportEye({ ...fast.request, eye: 'left', maxBytes: 20_000, pollMs: 60_000 }), /grew past the free space/);
});
