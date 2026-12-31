import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HostRunner } from '../src/host-runner.ts';

// Intent (startup order): a Stop sent while the panel still reads starting cancels the start and ends the host the same
// way whether the host exits when asked, ignores the request, or answers ready only while its shutdown is held.
// The stand-in host answers ready only when the test releases it, and exits on a graceful close only when the test
// allows it. The test observes the child by its process id, not by the runner's 'exit' event, and it kills its own child
// by process id in a finally block, never through the Stop path under test.
// With XRB_STARTUP_TRACE_DIR set, each run also writes its ordered events, so the order can be compared between builds.

type Event = { at: number; what: string };
interface Case { name: string; ignoreClose: boolean; readyDuringShutdown: boolean }

const CASES: Case[] = [
  { name: 'exit-when-asked', ignoreClose: false, readyDuringShutdown: false },
  { name: 'ignores-request', ignoreClose: true, readyDuringShutdown: false },
  { name: 'ready-during-shutdown', ignoreClose: false, readyDuringShutdown: true },
];

const EXIT_DEADLINE_MS = 25_000;
// The stand-in ends itself after this long, so a broken test cannot leave it running. Longer than the 20 s grace.
const FAIL_SAFE_MS = 50_000;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const exists = (file: string) => fs.access(file).then(() => true, () => false);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function waitFor(what: string, ready: () => boolean | Promise<boolean>, timeoutMs = 15_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!await ready()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(5);
  }
}

async function startupRun(t: TestContext, c: Case, build: string) {
  const dir = await temporaryDirectory(t, { prefix: 'startup-order' });
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const files = {
    close: path.join(dir, 'close'), release: path.join(dir, 'release'), answered: path.join(dir, 'ready-answered'),
    exitRelease: path.join(dir, 'exit-release'), exit: path.join(dir, 'exit-code'), spawned: path.join(dir, 'spawned.json'),
    host: path.join(dir, 'fake-host.mjs'),
  };
  await fs.writeFile(files.host, `
import fs from 'node:fs';
const launch = process.env.APP_MONITOR_PLACEMENT;
const f = ${JSON.stringify(files)};
const ignoreClose = ${c.ignoreClose}, holdExit = ${c.readyDuringShutdown};
let answered = false, exitScheduled = false;
process.on('exit', code => fs.writeFileSync(f.exit, String(code)));
setTimeout(() => process.exit(0), ${FAIL_SAFE_MS});
// Written whole and then renamed, so a reader never sees a partial pid.
fs.writeFileSync(f.spawned + '.tmp', JSON.stringify({ pid: process.pid }));
fs.renameSync(f.spawned + '.tmp', f.spawned);
console.log('@channel ws://127.0.0.1:1/?token=t');
setInterval(() => {
  if (!answered && fs.existsSync(f.release)) {
    answered = true;
    process.stdout.write('@monitor-placement ' + JSON.stringify({ v: 1, launch, ok: true }) + '\\n');
    fs.writeFileSync(f.answered, '');
  }
  if (!ignoreClose && fs.existsSync(f.close) && (!holdExit || fs.existsSync(f.exitRelease)) && !exitScheduled) {
    exitScheduled = true;
    setTimeout(() => process.exit(0), 100);
  }
}, 5);
`);

  const t0 = Date.now(), events: Event[] = [], at = () => Date.now() - t0;
  const mark = (what: string) => events.push({ at: at(), what });
  const runner = new HostRunner(async () => [], async (pid, force) => {
    mark(force ? 'kill forced' : 'kill graceful');
    if (force) { try { process.kill(pid); } catch { /* already gone */ } }
    else await fs.writeFile(files.close, '');
  });
  runner.placementTimeoutMs = 60_000;
  const states: string[] = [];
  runner.on('state', (s: { phase: string }) => {
    if (states.at(-1) !== s.phase) { states.push(s.phase); mark(`state ${s.phase}`); }
  });

  let pid: number | undefined;
  try {
    mark('start request');
    const starting = runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [files.host], placement: { label: 'Right screen' } })
      .then(() => 'started', (error: Error) => `rejected: ${error.message}`);

    await waitFor('the stand-in host to start', () => exists(files.spawned));
    pid = (JSON.parse(await fs.readFile(files.spawned, 'utf8')) as { pid: number }).pid;
    const childPid = pid;
    mark('host spawned');
    await waitFor('the panel to show the spawned host', () => runner.state().pid === childPid);
    assert.equal(runner.state().phase, 'starting', 'the spawned host is still awaiting its ready answer');
    const hostExitedAt = new Promise<number | null>(resolve => {
      const watch = setInterval(() => {
        if (!alive(childPid)) { clearInterval(watch); resolve(at()); }
        else if (at() > EXIT_DEADLINE_MS) { clearInterval(watch); resolve(null); }
      }, 5);
    });

    const phaseAtStop = runner.state().phase;
    mark(`stop request at ${phaseAtStop}`);
    // Liveness is read in Stop's own settlement, before anything else can change it.
    let stopReturnedAt: number | undefined, aliveWhenStopReturned: boolean | undefined;
    const stopping = runner.stop().then(() => {
      stopReturnedAt = at(); aliveWhenStopReturned = alive(childPid); mark('stop returned');
    });
    let readyWhileStopPending: boolean | undefined;
    if (c.readyDuringShutdown) {
      await waitFor('Stop to be under way', () => runner.state().phase === 'stopping');
      await fs.writeFile(files.release, '');
      mark('release ready');
      await waitFor('the host to answer ready', () => exists(files.answered));
      // The ready answer has gone out while Stop is still pending and the host is still alive.
      readyWhileStopPending = stopReturnedAt === undefined && alive(childPid);
      mark('ready answered during shutdown');
      await fs.writeFile(files.exitRelease, '');
    }
    await stopping;
    const outcome = await starting;
    const exitedAt = await hostExitedAt;
    const hostExitCode = await fs.readFile(files.exit, 'utf8').then(Number, () => null);
    const last = runner.state().last;
    return {
      build, case: c.name, phaseAtStop, outcome, states, final: runner.state().phase, hostExitCode,
      panelExitCode: last?.exitCode ?? null, forced: last?.forced ?? null, aliveWhenStopReturned, readyWhileStopPending,
      stopReturnedAt, hostExitedAt: exitedAt, events,
    };
  } finally {
    // Owned child only: a leftover from a failed run is ended by its id here, bounded, before the fixture folder goes.
    if (pid !== undefined && alive(pid)) {
      process.kill(pid);
      await waitFor('the stand-in host to be gone', () => !alive(pid!), 5_000).catch(() => undefined);
    }
  }
}

for (const c of CASES) {
  test(`startup Stop ${c.name}: the start is cancelled and the host ends before Stop returns`, { timeout: 60_000 }, async t => {
    const trace = await startupRun(t, c, process.env.XRB_STARTUP_BUILD ?? 'head');
    if (process.env.XRB_STARTUP_TRACE_DIR) await fs.writeFile(path.join(process.env.XRB_STARTUP_TRACE_DIR, `${trace.build}-${c.name}.json`), JSON.stringify(trace, null, 1));
    assert.equal(trace.phaseAtStop, 'starting', 'Stop is sent while the panel reads starting');
    assert.equal(trace.outcome, 'rejected: Native launch was cancelled', 'the start is cancelled, not answered');
    assert.ok(!trace.states.includes('running'), 'no Running transition happens during the cancelled start');
    assert.equal(trace.final, 'idle');
    assert.equal(trace.aliveWhenStopReturned, false, 'Stop returns only after the host process is gone');
    assert.notEqual(trace.hostExitedAt, null, 'the host process exits within the deadline');
    assert.equal(trace.forced, c.ignoreClose, 'a host that ignores the request is ended by force; one that exits when asked is not');
    const kinds = trace.events.map(e => e.what);
    if (c.ignoreClose) {
      assert.equal(trace.hostExitCode, null, 'a host that ignores the request is killed before it exits on its own');
      assert.ok(kinds.indexOf('kill graceful') !== -1 && kinds.indexOf('kill graceful') < kinds.indexOf('kill forced'), 'the graceful request precedes the forced kill');
    } else {
      assert.equal(trace.hostExitCode, 0, 'a host that exits when asked exits with code 0');
      assert.ok(!kinds.includes('kill forced'), 'a host that exits when asked is never force-killed');
    }
    if (c.readyDuringShutdown) {
      assert.equal(trace.readyWhileStopPending, true, 'the ready answer goes out while Stop is pending and the host is alive');
      assert.ok(kinds.indexOf('state stopping') < kinds.indexOf('release ready'), 'the ready answer is released after Stop has begun');
    }
  });
}
