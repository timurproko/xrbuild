import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { JobRunner, JobCancelled, endSuspendedLeftovers, killTree, runProcess } from '../src/jobs.ts';
import { runGit, runUpdate, type GitRunner } from '../src/update.ts';
import { CHECKOUT_JOURNAL } from '../src/update-checkout.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { fixture, git } from './helpers/update-fixture.ts';

const until = async (check: () => boolean | Promise<boolean>) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 25)); }
  assert.fail('Timed out waiting for owned work');
};
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const treeScript = `const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'inherit'});console.log('OWNED '+process.pid+' '+c.pid);setInterval(()=>{},1000);`;

for (const kind of ['host-rebuild', 'update'] as const) test(`${kind} Cancel waits for the owned command tree, leaves an unrelated process alive and prevents later commands`, async t => {
  const unrelated = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  t.after(() => killTree(unrelated.pid));
  const jobs = new JobRunner();
  const job = jobs.start(kind, null, kind, async ctx => {
    await ctx.run(process.execPath, ['-e', treeScript]);
    assert.fail('no command after cancellation');
  });
  t.after(() => { if (!job.endedMs) jobs.cancel(job.id); });
  await until(() => job.lines.some(line => line.startsWith('OWNED ')));
  const pids = job.lines.find(line => line.startsWith('OWNED '))!.split(' ').slice(1).map(Number);
  assert.equal(pids.length, 2);
  jobs.cancel(job.id);
  await jobs.wait(job);
  assert.equal(job.cancelled, true); assert.equal(job.state, 'cancelled');
  assert.match(job.error!, /cancelled/); assert.ok(job.lines.some(line => line.startsWith('CANCELLED:')));
  await until(() => pids.every(pid => !alive(pid)));
  assert.ok(alive(unrelated.pid!), 'Cancel must not target an unrelated process');
});

test('Cancel during admission skips the body, and a body that returns after Cancel cannot report success', async () => {
  const jobs = new JobRunner();
  let admit!: () => void;
  jobs.beforeStart = () => new Promise<void>(resolve => { admit = resolve; });
  const queued = jobs.start('update', null, 'Update', async () => assert.fail('cancelled queued body ran'));
  jobs.cancel(queued.id); admit(); await jobs.wait(queued);
  assert.equal(queued.cancelled, true); assert.equal(queued.state, 'cancelled');
  jobs.beforeStart = () => {};
  let finish!: () => void;
  const running = jobs.start('update', null, 'Update', async () => new Promise<void>(resolve => { finish = resolve; }));
  jobs.cancel(running.id); finish(); await jobs.wait(running);
  assert.equal(running.cancelled, true); assert.equal(running.state, 'cancelled');
});

test('fresh recipe worker kills its active command and finishes finally cleanup before Cancel completes', async t => {
  const f = await fixture(t), cleaned = path.join(f.root, 'cleaned');
  const source = `import fs from 'node:fs/promises';import {workerJobContext} from ${JSON.stringify(new URL('../src/jobs.ts', import.meta.url).href)};
    const {ctx,dispose}=workerJobContext();try{await ctx.run(process.execPath,['-e',${JSON.stringify(treeScript)}]);}catch{}finally{await fs.writeFile(${JSON.stringify(cleaned)},'cleanup complete');dispose();}`;
  const abort = new AbortController(), lines: string[] = [];
  const running = runProcess(process.execPath, ['--input-type=module', '-e', source], line => lines.push(line), { cancellation: 'ipc' }, abort.signal);
  const rejected = assert.rejects(running, JobCancelled);
  await until(() => lines.some(line => line.startsWith('OWNED ')));
  const pids = lines.find(line => line.startsWith('OWNED '))!.split(' ').slice(1).map(Number);
  abort.abort(); await rejected;
  assert.equal(await fs.readFile(cleaned, 'utf8'), 'cleanup complete');
  await until(() => pids.every(pid => !alive(pid)));
});

test('cancellable Update preserves workspace data but treats core locks and settings as ordinary source', async t => {
  const f = await fixture(t);
  await f.core.publish('pnpm-lock.yaml', 'core lock source\n');
  const coreTarget = await f.core.publish('xrb-panel.json', 'core source\n');
  const workspaceTarget = await f.workspace.publish('xrb-panel.json', 'remote defaults\n');
  await fs.writeFile(path.join(f.workspace.checkout, 'xrb-panel.json'), 'personal settings\n');
  const jobs = new JobRunner();
  const job = jobs.start('update', null, 'Update', ctx => runUpdate(f.workspace.checkout, ctx, {
    core: f.core.checkout, git: f.runner, setupCore: async () => {}, outputsReady: async () => true, rebuild: async () => [],
  }));
  await jobs.wait(job); assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(f.core.head(), coreTarget); assert.equal(f.workspace.head(), workspaceTarget);
  assert.equal(await fs.readFile(path.join(f.core.checkout, 'pnpm-lock.yaml'), 'utf8'), 'core lock source\n');
  assert.equal(await fs.readFile(path.join(f.core.checkout, 'xrb-panel.json'), 'utf8'), 'core source\n');
  assert.equal(await fs.readFile(path.join(f.workspace.checkout, 'xrb-panel.json'), 'utf8'), 'personal settings\n');
});

test('Cancel in Pull kills real Git and its descendants, retains a partial checkout journal and safely retries', async t => {
  const f = await fixture(t), dir = f.workspace.checkout, before = f.workspace.head();
  const local = path.join(dir, 'xrb-panel.json'); await fs.writeFile(local, 'personal settings\n');
  const target = await f.workspace.publish('shared.txt', 'incoming source\n');
  const originalIndex = await fs.readFile(path.join(dir, '.git/index'));
  const script = path.join(f.root, 'held-git.cjs'); await fs.writeFile(script, treeScript);
  const jobs = new JobRunner(); let held = false, built = false, log = (_line: string) => {};
  const runner: GitRunner = async (args, cwd, opts) => {
    if (!held && args[0] === 'read-tree' && args.includes('-u') && !args.includes('-n')) {
      held = true;
      // An interrupted Git checkout can have written some source bytes, but not published its index/ref.
      await fs.writeFile(path.join(dir, 'shared.txt'), 'incoming source\n');
      return runGit(['-c', `alias.block=!"${process.execPath.replaceAll('\\', '/')}" "${script.replaceAll('\\', '/')}"`, 'block'], cwd, { ...opts, onLine: log });
    }
    return f.runner(args, cwd, opts);
  };
  const job = jobs.start('update', null, 'Update', ctx => { log = ctx.line; return runUpdate(dir, ctx, { git: runner, rebuild: async () => { built = true; return []; } }); });
  t.after(() => { if (!job.endedMs) jobs.cancel(job.id); });
  await until(() => job.lines.some(line => line.startsWith('OWNED ')));
  assert.equal(job.step, 'pull', 'the stalled command is actually in Step 4');
  const pids = job.lines.find(line => line.startsWith('OWNED '))!.split(' ').slice(1).map(Number);
  jobs.cancel(job.id); await jobs.wait(job);
  assert.equal(job.cancelled, true); assert.equal(job.state, 'cancelled'); assert.equal(job.error, 'Update cancelled'); assert.equal(built, false);
  await until(() => pids.every(pid => !alive(pid)));
  assert.equal(f.workspace.head(), before);
  assert.deepEqual(await fs.readFile(path.join(dir, '.git/index')), originalIndex);
  assert.equal(await fs.readFile(local, 'utf8'), 'personal settings\n');
  await fs.access(path.join(dir, '.git', CHECKOUT_JOURNAL));
  await assert.rejects(fs.access(path.join(dir, '.git/index.lock')), { code: 'ENOENT' });
  assert.ok(job.lines.some(line => line.includes('Retry Update to resume')));
  await fs.writeFile(path.join(dir, 'other.txt'), 'unrelated local edit\n');
  await runUpdate(dir, f.ctx, { git: f.runner, outputsReady: async () => true, rebuild: async () => [] });
  assert.equal(f.workspace.head(), target);
  assert.equal(await fs.readFile(local, 'utf8'), 'personal settings\n');
  assert.equal(await fs.readFile(path.join(dir, 'other.txt'), 'utf8'), 'unrelated local edit\n');
  await assert.rejects(fs.access(path.join(dir, '.git', CHECKOUT_JOURNAL)), { code: 'ENOENT' });
  assert.equal(git(dir, 'diff', '--cached', '--name-only'), '');
});

// Source: an Update that waited forever in hosted CI. Its list read was cancelled while Git was starting a child; taskkill /T
// missed that child, which stayed suspended holding Git's output pipes, so the cancelled Git never reported 'close' and
// its process could not exit. The script reproduces that state: a parent that exits first creates a suspended process
// holding the owned tree's output, so the tree taskkill walks never reaches it.
const SUSPENDED_HOLDER = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class SuspendedHolder {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct StartupInfo { public int cb; public string reserved, desktop, title; public int x, y, width, height, columns, rows, fill, flags;
    public short show, reserved2Size; public IntPtr reserved2, input, output, error; }
  [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process, thread; public int processId, threadId; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool CreateProcessW(string app, StringBuilder command, IntPtr processAttributes, IntPtr threadAttributes, bool inherit,
    uint flags, IntPtr environment, string folder, ref StartupInfo startup, out ProcessInfo info);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
  public static int Start(string app) {
    var startup = new StartupInfo(); startup.cb = Marshal.SizeOf(startup); startup.flags = 0x100;
    startup.input = GetStdHandle(-10); startup.output = GetStdHandle(-11); startup.error = GetStdHandle(-12);
    ProcessInfo info;
    // CREATE_SUSPENDED | CREATE_NO_WINDOW, inheriting the standard handles: the owned tree's output pipes.
    if (!CreateProcessW(app, new StringBuilder("\\"" + app + "\\""), IntPtr.Zero, IntPtr.Zero, true, 0x08000004, IntPtr.Zero, null, ref startup, out info))
      throw new System.ComponentModel.Win32Exception();
    return info.processId;
  }
}
'@
"HOLDER $([SuspendedHolder]::Start("$env:SystemRoot\\System32\\cmd.exe"))"`;

// The holder's parent exits before the Cancel, so nothing left ties the holder to the command: the sweep only names it,
// and the Cancel still ends.
for (const runner of ['runGit', 'runProcess'] as const) test(`Cancel of ${runner} ends when a process its tree left suspended holds the output`, { skip: process.platform !== 'win32', timeout: 60_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'suspended-holder' });
  const holder = path.join(root, 'holder.ps1'), owned = path.join(root, 'owned.cjs');
  await fs.writeFile(holder, SUSPENDED_HOLDER);
  await fs.writeFile(owned, `const b=require('node:child_process').spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',${JSON.stringify(holder)}],{stdio:'inherit'});
    b.on('exit',code=>console.log('PARENT EXITED '+code));setInterval(()=>{},1000);`);
  const lines: string[] = [], abort = new AbortController();
  const running = runner === 'runGit'
    ? runGit(['-c', `alias.hold=!"${process.execPath.replaceAll('\\', '/')}" "${owned.replaceAll('\\', '/')}"`, 'hold'], root, { signal: abort.signal, onLine: line => lines.push(line) })
    : runProcess(process.execPath, [owned], line => lines.push(line), {}, abort.signal);
  const cancelled = assert.rejects(running, JobCancelled);
  await until(() => lines.some(line => line.startsWith('PARENT EXITED ')));
  assert.deepEqual(lines.filter(line => line.startsWith('PARENT EXITED ')), ['PARENT EXITED 0'], lines.join('\n'));
  const held = Number(lines.find(line => line.startsWith('HOLDER '))!.split(' ')[1]);
  t.after(() => { if (alive(held)) process.kill(held); });
  t.mock.method(console, 'warn', () => {});
  abort.abort();
  await cancelled;
});

test('killTree answers each process of the tree it ended', { skip: process.platform !== 'win32' }, async () => {
  const lines: string[] = [];
  const root = spawn(process.execPath, ['-e', treeScript], { stdio: ['ignore', 'pipe', 'ignore'] });
  root.stdout.setEncoding('utf8').on('data', (text: string) => lines.push(text));
  await until(() => lines.join('').includes('OWNED '));
  const pids = /OWNED (\d+) (\d+)/.exec(lines.join(''))!.slice(1).map(Number);
  const named = await killTree(root.pid);
  assert.deepEqual(pids.filter(pid => !named.includes(pid)), [], `taskkill named ${named.join(', ')}`);
});

// A sweep after a Cancel must not end a program of the person's own that happens to start suspended meanwhile.
test('the leftover sweep ends a suspended process a process of the command left, and leaves and names one no process of the command started', { skip: process.platform !== 'win32', timeout: 60_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'suspended-leftovers' });
  const holder = path.join(root, 'holder.ps1');
  await fs.writeFile(holder, SUSPENDED_HOLDER);
  const fromMs = Date.now();
  const leave = async () => {
    const parent = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', holder], { stdio: ['ignore', 'pipe', 'ignore'] });
    let said = '';
    parent.stdout.setEncoding('utf8').on('data', (text: string) => { said += text; });
    const exited = new Promise(resolve => parent.once('exit', resolve));
    await until(() => /HOLDER \d+/.test(said));
    const held = Number(/HOLDER (\d+)/.exec(said)![1]);
    t.after(() => { if (alive(held)) process.kill(held); });
    await exited; parent.stdout.destroy();
    return { parent: parent.pid!, held };
  };
  const [owned, other] = await Promise.all([leave(), leave()]);
  const warned = t.mock.method(console, 'warn', () => {});
  await endSuspendedLeftovers({ tree: [owned.parent], fromMs, toMs: Date.now() });
  await until(() => !alive(owned.held));
  assert.ok(alive(other.held), 'a suspended process whose parent was not the command\'s stays');
  const left = warned.mock.calls.map(call => String(call.arguments[0])).filter(line => line.startsWith('Left alone'));
  assert.equal(left.length, 1, left.join('\n'));
  assert.ok(left[0]!.includes(`cmd.exe ${other.held}, started by ${other.parent}`), left[0]);
  assert.ok(!left[0]!.includes(`cmd.exe ${owned.held},`), left[0]);
});
