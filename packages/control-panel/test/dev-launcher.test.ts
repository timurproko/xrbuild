import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// The launcher is a native executable built by CMake (native/dev-launcher); CI builds it for the group that runs this file.
// The planner selects a test for a changed file it names in a literal new URL(..., import.meta.url), so these three do.
const nativeSources = [
  new URL('../../../native/dev-launcher/main.cpp', import.meta.url),
  new URL('../../../native/dev-launcher/CMakeLists.txt', import.meta.url),
  new URL('../../../native/cmake/PortableArtifacts.cmake', import.meta.url),
];
const launcher = process.env.XRB_TEST_DEV_LAUNCHER;
const skip = process.platform !== 'win32' || !launcher;
const fixture = fileURLToPath(new URL('./fixtures/dev-launcher-tree.mjs', import.meta.url));
const node = `"${process.execPath}" "${fixture}"`;
const quoted = (value: string) => `"${value}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const scratchOf = (t: TestContext) => temporaryDirectory(t, { prefix: 'dl' });
const pidsOf = (file: string) => { try { return readFileSync(file, 'utf8').split('\n').filter(Boolean).map(Number); } catch { return []; } };
async function recorded(file: string, count: number) {
  for (let i = 0; i < 500 && pidsOf(file).length < count; i++) await sleep(20);
  return pidsOf(file);
}

let run = 0;
interface Started { exited: Promise<{ code: number | null; stdout: string; stderr: string }>; ended: Promise<void>; pipe: string; child: ChildProcess }
/** Starts the launcher with the tail after "--" passed verbatim, as the panel will. The test owns everything it starts. */
function start(t: TestContext, tail: string, options: { pipe?: boolean; env?: NodeJS.ProcessEnv; stdio?: any; cwd?: string; exe?: string; pipeName?: string } = {}): Started {
  const exe = options.exe ?? launcher!;
  const name = options.pipeName ?? `xrb-dev-launcher-test-${process.pid}-${++run}`;
  const child = spawn(exe, [`${options.pipe === false ? '' : `--control-pipe ${name} `}-- ${tail}`],
    { argv0: quoted(exe), windowsVerbatimArguments: true, windowsHide: true, stdio: options.stdio ?? ['ignore', 'pipe', 'pipe'], env: options.env ?? process.env, cwd: options.cwd });
  let stdout = '', stderr = '';
  child.stdout?.on('data', d => { stdout += d; }); child.stderr?.on('data', d => { stderr += d; });
  const exited = new Promise<{ code: number | null; stdout: string; stderr: string }>(resolve => child.once('close', code => resolve({ code, stdout, stderr })));
  const ended = new Promise<void>(resolve => child.once('exit', () => resolve()));
  // Killing the launcher closes its job, which ends whatever a failed assertion left behind. Nothing is signalled by a
  // recorded pid, which may belong to another process by then. The launcher is gone before the scratch folder is removed.
  onTeardown(t, async () => {
    if (child.exitCode === null) child.kill();
    let timer: NodeJS.Timeout | undefined;
    const gone = await Promise.race([exited.then(() => true), new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 10000); })]);
    clearTimeout(timer);
    if (!gone) throw new Error('the launcher did not end within 10 s of teardown, so its tree may still run');
  });
  return { exited, ended, pipe: name, child };
}
/** Connects to the launcher's control pipe; resolves once it has said the child runs. */
async function control(t: TestContext, started: Started) {
  for (let attempt = 0; attempt < 250; attempt++) {
    const socket = await new Promise<net.Socket | null>(resolve => {
      const s = net.connect(`\\\\.\\pipe\\${started.pipe}`); s.once('connect', () => resolve(s)); s.once('error', () => resolve(null));
    });
    if (!socket) { await sleep(20); continue; }
    onTeardown(t, () => socket.destroy());
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the launcher never said ready')), 10000);
      socket.once('data', d => { clearTimeout(timer); String(d) === 'ready\n' ? resolve() : reject(new Error(String(d))); });
      socket.once('close', () => { clearTimeout(timer); reject(new Error('the control pipe closed before ready')); });
      socket.once('error', reject);
    });
    return socket;
  }
  throw new Error('control pipe never appeared');
}
const finalLine = (stderr: string) => stderr.trimEnd().split('\n').at(-1);

test('the built executable names no runtime DLL from the listed set and carries an asInvoker manifest', { skip }, () => {
  for (const source of nativeSources) assert.equal(existsSync(source), true, String(source));
  const binary = readFileSync(launcher!).toString('latin1');
  assert.doesNotMatch(binary, /vcruntime\d*\.dll|msvcp\d*\.dll|ucrtbase\.dll|api-ms-win-crt/i, 'a listed C runtime DLL name appears in the executable');
  assert.match(binary, /requestedExecutionLevel level=['"]asInvoker['"]/);
});

test('--version prints one version line', { skip }, async t => {
  const version = spawn(launcher!, ['--version'], { windowsHide: true });
  let out = ''; version.stdout.on('data', d => { out += d; });
  assert.equal(await new Promise(resolve => version.once('close', resolve)), 0);
  assert.match(out, /^xrb-dev-launcher \d+\n$/);
});

test('no command is a usage error that starts nothing', { skip }, async t => {
  const { code, stderr } = await start(t, '', { pipe: false }).exited;
  assert.equal(code, 123);
  assert.match(finalLine(stderr)!, /^\[launcher\] usage: /);
});

test('the command line, environment and streams reach the child as the cmd wrapper expects', { skip }, async t => {
  const { code, stdout, stderr } = await start(t, `cmd.exe /d /s /c "echo %XRB_LAUNCHER_VALUE%& echo "two  spaces"& echo problem 1>&2"`, { env: { ...process.env, XRB_LAUNCHER_VALUE: 'from-env' } }).exited;
  assert.equal(code, 0);
  assert.equal(stdout, 'from-env\r\n"two  spaces"\r\n');
  assert.match(stderr, /^problem \r\n\[launcher\] job empty, root exit 0\n$/);
});

test('the child keeps the caller\'s folder and reads no input from the caller', { skip }, async t => {
  const dir = await scratchOf(t);
  const started = start(t, `${node} probe x`, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
  started.child.stdin!.write('secret from the caller\n');
  const { code, stdout } = await started.exited;
  assert.equal(code, 0);
  const seen = JSON.parse(stdout);
  assert.equal(seen.cwd.toLowerCase(), path.resolve(dir).toLowerCase());
  assert.deepEqual({ stdin: seen.stdin, eof: seen.eof }, { stdin: 0, eof: true }, 'stdin is NUL: it ends at once and holds nothing');
});

test('an executable path with spaces works when the owner quotes it, and the tail stays as given', { skip }, async t => {
  const dir = await scratchOf(t);
  const spaced = path.join(dir, 'a folder with spaces');
  mkdirSync(spaced);
  const copy = path.join(spaced, 'xrb-dev-launcher.exe');
  copyFileSync(launcher!, copy);
  const { code, stdout } = await start(t, 'cmd.exe /d /s /c "echo   kept   as   given"', { exe: copy }).exited;
  assert.equal(code, 0);
  assert.equal(stdout, '  kept   as   given\r\n');
});

test('the prepared worker keeps its Node IPC channel', { skip }, async t => {
  const started = start(t, `${node} ipc x`, { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  const messages: unknown[] = [];
  started.child.on('message', message => { messages.push(message); if (message === 'ready') started.child.send('activate'); });
  const { code, stderr } = await started.exited;
  assert.deepEqual(messages, ['ready', 'activated']);
  assert.equal(code, 0);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 0');
});

test('a child that cannot start starts nothing and the launcher says so', { skip }, async t => {
  const dir = await scratchOf(t);
  const { code, stderr } = await start(t, quoted(path.join(dir, 'missing.exe'))).exited;
  assert.equal(code, 121);
  assert.match(finalLine(stderr)!, /^\[launcher\] child could not start \(error \d+\)$/);
});

test('a control pipe that someone else already owns starts nothing', { skip }, async t => {
  const dir = await scratchOf(t), file = path.join(dir, 'squat.txt');
  const pipe = `xrb-dev-launcher-test-squat-${process.pid}`;
  const server = net.createServer(); t.after(() => server.close());
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(`\\\\.\\pipe\\${pipe}`, resolve); });
  const { code, stderr } = await start(t, `${node} tree ${quoted(file)} 1 hold`, { pipeName: pipe }).exited;
  assert.equal(code, 120);
  assert.match(finalLine(stderr)!, /^\[launcher\] job setup failed: control pipe \(error \d+\)$/);
  assert.deepEqual(pidsOf(file), []);
});

test('a failing root reports its own code, and a code that collides with the launcher\'s is told apart', { skip }, async t => {
  const failed = await start(t, `${node} exit x 7`).exited;
  assert.equal(failed.code, 7);
  assert.equal(finalLine(failed.stderr), '[launcher] job empty, root exit 7');
  const collides = await start(t, `${node} exit x 121`).exited;
  assert.equal(collides.code, 125);
  assert.equal(finalLine(collides.stderr), '[launcher] job empty, root exit 121');
});

test('a fast-forking tree is gone when the root exits, before the launcher does', { skip }, async t => {
  const file = path.join(await scratchOf(t), 'fast.txt');
  const { code, stderr } = await start(t, `cmd.exe /d /s /c "${node} tree ${quoted(file)} 6 exit 0"`).exited;
  assert.equal(code, 0);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 0');
  const all = pidsOf(file);
  assert.equal(all.length, 19);
  assert.deepEqual(all.filter(alive), [], 'every recorded process is gone');
});

test('a grandchild still running after its parent exited is ended with the job', { skip }, async t => {
  const file = path.join(await scratchOf(t), 'orphan.txt');
  const { code, stderr } = await start(t, `${node} orphan ${quoted(file)}`).exited;
  assert.equal(code, 0);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 0');
  const all = pidsOf(file);
  assert.equal(all.length, 3);
  assert.deepEqual(all.filter(alive), []);
});

test('Stop ends a running tree and the launcher exits reporting it', { skip }, async t => {
  const file = path.join(await scratchOf(t), 'stop.txt');
  const started = start(t, `${node} tree ${quoted(file)} 4 hold`);
  const socket = await control(t, started);
  const all = await recorded(file, 13);
  assert.equal(all.length, 13);
  assert.equal(all.every(alive), true, 'the tree runs before Stop');
  socket.write('stop\n');
  const { code, stderr } = await started.exited;
  assert.equal(code, 1);
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 1, stopped');
  assert.deepEqual(all.filter(alive), []);
});

test('the owner closing the control pipe is a Stop', { skip }, async t => {
  const file = path.join(await scratchOf(t), 'close.txt');
  const started = start(t, `${node} tree ${quoted(file)} 1 hold`);
  const socket = await control(t, started);
  socket.destroy();
  const { stderr } = await started.exited;
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 1, stopped');
});

test('when the launcher itself is killed its job closes and the whole tree goes with it', { skip }, async t => {
  const file = path.join(await scratchOf(t), 'death.txt');
  const started = start(t, `${node} tree ${quoted(file)} 3 hold`);
  await control(t, started);
  const all = await recorded(file, 10);
  assert.equal(all.length, 10);
  assert.equal(all.every(alive), true);
  started.child.kill();
  // The deadline starts when the launcher process ends, not when its output closes. all[0] is the root command itself.
  await started.ended;
  for (let i = 0; i < 250 && all.some(alive); i++) await sleep(20);
  assert.deepEqual(all.filter(alive), [], 'no report is possible, but the root and every descendant are gone');
});

test('works nested in another job: the inner launcher starts and ends its command, and the outer Stop ends the inner job too', { skip }, async t => {
  const inner = await start(t, `"${launcher}" -- ${node} exit x 0`).exited;
  assert.equal(inner.code, 0, inner.stderr);
  assert.equal(inner.stderr.match(/job empty, root exit 0/g)?.length, 2, 'both the inner and the outer job reported empty');
  const file = path.join(await scratchOf(t), 'nested.txt');
  const started = start(t, `"${launcher}" -- ${node} tree ${quoted(file)} 2 hold`);
  const socket = await control(t, started);
  const all = await recorded(file, 7);
  assert.equal(all.length, 7);
  socket.write('stop\n');
  const { code, stderr } = await started.exited;
  assert.equal(code, 1);
  // The inner launcher is a member of the outer job and is ended with it, so only the outer one can report.
  assert.equal(finalLine(stderr), '[launcher] job empty, root exit 1, stopped');
  assert.deepEqual(all.filter(alive), []);
});
