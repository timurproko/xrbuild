// Explicit real-host lane (nightly Host build and tests job, and ci-lanes.yml lane native). Press Run through the real panel server
// with the built app-host.exe, the way the panel starts it (stdout and stdin pipes, windowsHide), until the host's first @status
// line, then Stop, and check that no host process is left.
// Intent (XR2-1125 part desktop-launch-fails-fast): Run reports the app as running only once the real host is up, and a windowed app
// on a chosen monitor is really visible although the panel starts the host with its window hidden.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { HostRunner } from '../src/host-runner.ts';
import { orderlyStopProblems, scopedCloseRecorder } from './native-stop-proof.ts';
import { runOperationFixture } from './run-operation.fixture.ts';

const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
const enabled = process.platform === 'win32' && !!workspace;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// A query that fails is not a count of zero: it rejects, so a failed PowerShell run can never read as "no process left".
const powershell = (script: string) => new Promise<string>((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 60_000 }, (error, out) => error ? reject(error) : resolve(String(out ?? '').trim())));
const counted = async (script: string) => { const text = await powershell(script), n = Number(text); assert.ok(text !== '' && Number.isInteger(n) && n >= 0, `the query answered a count, not ${JSON.stringify(text)}`); return n; };
const visibleWindows = async (pid: number) => counted(`Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Visible {
  private delegate bool Callback(IntPtr window, IntPtr parameter);
  [DllImport("user32.dll")] private static extern bool EnumWindows(Callback callback, IntPtr parameter);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
  public static int Count(int pid) { int n = 0; EnumWindows((w, p) => { uint owner; GetWindowThreadProcessId(w, out owner); if (owner == (uint)pid && IsWindowVisible(w)) n++; return true; }, IntPtr.Zero); return n; }
}
'@
[Visible]::Count(${pid})`);
const hostsLeft = async (exe: string) => counted(`$ErrorActionPreference = 'Stop'; @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq '${exe.replaceAll('/', '\\').replaceAll("'", "''")}' }).Count`);

async function realHostRun(t: test.TestContext, chooseMonitor: boolean) {
  const f = await runOperationFixture(t), host = (await resolvedHostPaths(REPO, workspace!)).exe;
  assert.ok(host, 'the built host is required in this explicit lane');
  if (chooseMonitor) {
    const monitors = (await f.client.request('GET', '/api/monitors')).json.monitors as Array<{ handle: string }>;
    if (!monitors?.length) return null;
    const view = await f.client.view('desk');
    const picked = await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'monitor', platform: view.platform, revision: view.workingRevision, handle: monitors[0].handle });
    assert.equal(picked.status, 200, JSON.stringify(picked.json));
  }
  // The hosted runner has no GPU: with the default Direct3D path Chromium's GPU process dies and the host exits with a breakpoint crash. --gpu=0 is the host's documented software compositing; the launch path under test is unchanged.
  // The runner's own close requests, forwarded unchanged, show that Stop reached this host rather than the host leaving on its own.
  // Only closes made inside the panel's own shutdown of the explicit Stop are recorded; the runner's automatic Stop does not pass through it.
  const { kills, record, within } = scopedCloseRecorder(), realKill = (f.panel.runner as any).kill, realShutDown = (f.panel as any).shutDownRun.bind(f.panel);
  (f.panel.runner as any).kill = (pid: number, force: boolean, ...rest: unknown[]) => { record(pid, force); return realKill(pid, force, ...rest); };
  (f.panel as any).shutDownRun = (...args: unknown[]) => within(() => realShutDown(...args));
  let launched: any = null;
  f.panel.runner.start = (request: object) => f.start(launched = { ...request, hostArgs: [...(request as any).hostArgs, '--gpu=0'], hostExe: host, acquisitionHelper: undefined });
  const pressedAt = Date.now();
  const reply = await f.client.act('desk', 'run', { mode: 'built' });
  if (reply.status === 202) { const job = await f.done(reply.json.id); assert.equal(job.state, 'done', job.error); }
  else assert.equal(reply.status, 200, JSON.stringify(reply.json));
  const runner = f.panel.runner, { pid } = runner.state() as { pid: number };
  const stop = async () => f.client.request('POST', '/api/run/stop', {});
  t.after(async () => { await stop().catch(() => {}); });
  return { f, runner, pid, host, stop, launched, kills, readyMs: Date.now() - pressedAt };
}

for (const chooseMonitor of [false, true]) test(`Run ${chooseMonitor ? 'on a chosen monitor' : 'on the primary monitor'} through the server reaches the first status line with the real host, then Stop leaves no process`, { skip: !enabled, timeout: 180_000 }, async t => {
  const run = await realHostRun(t, chooseMonitor);
  if (!run) return t.skip('the runner reports no monitor to choose');
  const { runner, pid, host, stop, launched, kills, readyMs } = run;
  console.log(`real host launch (${chooseMonitor ? 'chosen monitor' : 'primary monitor'}): Run answered Running ${readyMs} ms after the press, host uptime in its first status ${runner.state().status?.uptimeS} s`);
  assert.equal(runner.state().phase, 'running');
  assert.ok(runner.state().status, 'running starts at the host\'s first status line');
  assert.ok(await visibleWindows(pid) > 0, 'the host\'s window is visible although the panel started it hidden');
  if (!chooseMonitor) {
    // The real host's own exit code 3: a second host started while this one runs ends before any status line.
    const second = new HostRunner(async () => [], async () => {}), began = Date.now();
    await assert.rejects(second.start(launched), /^Error: another host is already running/);
    console.log(`real host early exit: ${second.state().warning} (${Date.now() - began} ms)`);
    assert.equal(second.state().phase, 'idle');
  }
  // The host must still be running when the explicit Stop is sent; an automatic close or its own exit before that is not evidence of it.
  const runningBefore = runner.state().phase === 'running';
  const stopped = await stop();
  const last = runner.state().last;
  const problems = orderlyStopProblems({ status: stopped.status, idle: runner.state().phase === 'idle', last, kills, pid, runningBefore });
  assert.deepEqual(problems, [], JSON.stringify({ reply: stopped.json, last, kills }));
  for (let i = 0; i < 100 && await hostsLeft(host) > 0; i++) await sleep(100);
  assert.equal(await hostsLeft(host), 0, 'no host process is left after Stop');
});
