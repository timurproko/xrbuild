import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The launcher is a native executable built by CMake (native/dev-launcher); CI builds it beside the mesh supervisor.
const launcher = process.env.XRB_TEST_DEV_LAUNCHER;
const skip = process.platform !== 'win32' || !launcher;
const fixture = fileURLToPath(new URL('./fixtures/dev-launcher-tree.mjs', import.meta.url));
const node = `"${process.execPath}" "${fixture}"`;
const quoted = (value: string) => `"${value}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

let run = 0;
const scratch = mkdtempSync(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'dev-launcher-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
const pids = (file: string) => readFileSync(file, 'utf8').split('\n').filter(Boolean).map(Number);

interface Started { exited: Promise<{ code: number | null; stdout: string; stderr: string }>; pipe: string; child: ReturnType<typeof spawn> }
/** Starts the launcher with the tail after "--" passed verbatim, as the panel will. */
function start(tail: string, { pipe = true, env = process.env, stdio = ['ignore', 'pipe', 'pipe'] as any }: { pipe?: boolean; env?: NodeJS.ProcessEnv; stdio?: any } = {}): Started {
  const name = `xrb-dev-launcher-test-${process.pid}-${++run}`;
  const child = spawn(launcher!, [`${pipe ? `--control-pipe ${name} ` : ''}-- ${tail}`], { windowsVerbatimArguments: true, windowsHide: true, stdio, env });
  let stdout = '', stderr = '';
  child.stdout?.on('data', d => { stdout += d; }); child.stderr?.on('data', d => { stderr += d; });
  const exited = new Promise<{ code: number | null; stdout: string; stderr: string }>(resolve => child.once('close', code => resolve({ code, stdout, stderr })));
  return { exited, pipe: name, child };
}
/** Connects to the launcher's control pipe; resolves once it has said the child runs. */
async function control(started: Started) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const socket = await new Promise<net.Socket | null>(resolve => {
      const s = net.connect(`\\\\.\\pipe\\${started.pipe}`); s.once('connect', () => resolve(s)); s.once('error', () => resolve(null));
    });
    if (!socket) { await sleep(20); continue; }
    await new Promise<void>((resolve, reject) => { socket.once('data', d => String(d) === 'ready\n' ? resolve() : reject(new Error(String(d)))); socket.once('error', reject); });
    return socket;
  }
  throw new Error('control pipe never appeared');
}
const finalLine = (stderr: string) => stderr.trimEnd().split('\n').at(-1);

test('--version prints a version and starts nothing', { skip }, async () => {
  assert.equal((await start('', { pipe: false }).exited).code, 123, 'no command is a usage error');
  const version = spawn(launcher!, ['--version'], { windowsHide: true });
  let out = ''; version.stdout.on('data', d => { out += d; });
  assert.equal(await new Promise(resolve => version.once('close', resolve)), 0);
  assert.match(out, /^xrb-dev-launcher \d+\n$/);
});

test('the command line, environment and streams reach the child as the cmd wrapper expects', { skip }, async () => {
  const { code, stdout, stderr } = await start(`cmd.exe /d /s /c "echo %XRB_LAUNCHER_VALUE%& echo "two  spaces"& echo problem 1>&2"`, { env: { ...process.env, XRB_LAUNCHER_VALUE: 'from-env' } }).exited;
  assert.equal(code, 0);
  assert.equal(stdout, 'from-env\r\n"two  spaces"\r\n');
  assert.match(stderr, /^problem \r\n\[launcher\] job empty, root exit 0\n$/);
});

test('the prepared worker keeps its Node IPC channel', { skip }, async () => {
  const started = start(`${node} ipc x`, { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  const messages: unknown[] = [];
  started.child.on('message', message => { messages.push(message); if (message === 'ready') started.child.send('activate'); });
  const { code, stderr } = await started.exited;
  assert.deepEqual(messages, ['ready', 'activated']);
  assert.equal(code, 0);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 0');
});

test('a child that cannot start starts nothing and the launcher says so', { skip }, async () => {
  const { code, stderr } = await start(quoted(path.join(scratch, 'missing.exe'))).exited;
  assert.equal(code, 121);
  assert.match(finalLine(stderr)!, /^\[launcher\] child could not start \(error \d+\)$/);
});

test('a failing root reports its own code, and a code that collides with the launcher\'s is told apart', { skip }, async () => {
  const failed = await start(`${node} exit x 7`).exited;
  assert.equal(failed.code, 7);
  assert.equal(finalLine(failed.stderr), '[launcher] job empty, root exit 7');
  const collides = await start(`${node} exit x 121`).exited;
  assert.equal(collides.code, 124);
  assert.equal(finalLine(collides.stderr), '[launcher] job empty, root exit 121');
});

test('a fast-forking tree is gone when the root exits, before the launcher does', { skip }, async () => {
  const file = path.join(scratch, 'fast.txt');
  const { code, stderr } = await start(`cmd.exe /d /s /c "${node} tree ${quoted(file)} 6 exit 0"`).exited;
  assert.equal(code, 0);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 0');
  const all = pids(file);
  assert.equal(all.length, 18);
  assert.deepEqual(all.filter(alive), [], 'every recorded process is gone');
});

test('a grandchild still running after its parent exited is ended with the job', { skip }, async () => {
  const file = path.join(scratch, 'orphan.txt');
  const { code, stderr } = await start(`${node} orphan ${quoted(file)}`).exited;
  assert.equal(code, 0);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 0');
  const all = pids(file);
  assert.equal(all.length, 2);
  assert.deepEqual(all.filter(alive), []);
});

test('Stop ends a running tree, waits for the job to empty and then the launcher exits', { skip }, async () => {
  const file = path.join(scratch, 'stop.txt');
  const started = start(`${node} tree ${quoted(file)} 4 hold`);
  const socket = await control(started);
  // The root records the whole tree and only then holds; wait for it through the file.
  for (let i = 0; i < 500 && (() => { try { return pids(file).length < 12; } catch { return true; } })(); i++) await sleep(20);
  const all = pids(file);
  assert.equal(all.length, 12);
  assert.equal(all.every(alive), true, 'the tree runs before Stop');
  socket.write('stop\n');
  const { code, stderr } = await started.exited;
  assert.equal(code, 1);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 1, stopped');
  assert.deepEqual(all.filter(alive), []);
  socket.destroy();
});

test('the owner closing the control pipe is a Stop', { skip }, async () => {
  const file = path.join(scratch, 'close.txt');
  const started = start(`${node} tree ${quoted(file)} 1 hold`);
  const socket = await control(started);
  socket.destroy();
  const { stderr } = await started.exited;
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 1, stopped');
});

test('works nested in another job: the inner launcher starts and ends its command, and the outer Stop ends the inner job too', { skip }, async () => {
  const inner = await start(`"${launcher}" -- ${node} exit x 0`).exited;
  assert.equal(inner.code, 0, inner.stderr);
  assert.equal(inner.stderr.match(/job empty, root exit 0/g)?.length, 2, 'both the inner and the outer job reported empty');
  const file = path.join(scratch, 'nested.txt');
  const started = start(`"${launcher}" -- ${node} tree ${quoted(file)} 2 hold`);
  const socket = await control(started);
  for (let i = 0; i < 500 && (() => { try { return pids(file).length < 6; } catch { return true; } })(); i++) await sleep(20);
  const all = pids(file);
  assert.equal(all.length, 6);
  socket.write('stop\n');
  const { code, stderr } = await started.exited;
  assert.equal(code, 1);
  // The inner launcher is a member of the outer job and is ended with it, so only the outer one can report.
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 1, stopped');
  assert.deepEqual(all.filter(alive), []);
  socket.destroy();
});
