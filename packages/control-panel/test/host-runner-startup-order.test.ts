import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { HostRunner } from '../src/host-runner.ts';

// Intent (startup order): a Stop sent while the panel still reads starting ends the host the same way whether the host
// exits when asked, ignores the request, or the Stop arrives as the host's ready answer does.
// The stand-in host holds back its ready answer until the test releases it. It records its own exit code, because the
// panel's 'exit' event is not emitted when a Stop has already cleared the host it belongs to.
// With XRB_STARTUP_TRACE_DIR set, each run also writes a trace of the start, each state read, the Stop and the exit,
// so the order can be compared between builds.

type Step = { at: number; what: string };
interface Case { name: string; ignoreClose: boolean; releaseWithStop: boolean }

const CASES: Case[] = [
  { name: 'exit-when-asked', ignoreClose: false, releaseWithStop: false },
  { name: 'ignores-request', ignoreClose: true, releaseWithStop: false },
  { name: 'ready-and-stop', ignoreClose: false, releaseWithStop: true },
];

async function startupRun(t: TestContext, c: Case, build: string) {
  const dir = await temporaryDirectory(t, { prefix: 'startup-order' });
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const closeFile = path.join(dir, 'close'), releaseFile = path.join(dir, 'release'), exitFile = path.join(dir, 'exit-code'), spawnedFile = path.join(dir, 'spawned'), hostFile = path.join(dir, 'fake-host.mjs');
  await fs.writeFile(hostFile, `
import fs from 'node:fs';
const launch = process.env.APP_MONITOR_PLACEMENT;
const close = ${JSON.stringify(closeFile)}, release = ${JSON.stringify(releaseFile)}, exitFile = ${JSON.stringify(exitFile)}, spawnedFile = ${JSON.stringify(spawnedFile)};
let answered = false;
process.on('exit', code => fs.writeFileSync(exitFile, String(code)));
fs.writeFileSync(spawnedFile, '');
console.log('@channel ws://127.0.0.1:1/?token=t');
setInterval(() => {
  if (!answered && fs.existsSync(release)) { answered = true; process.stdout.write('@monitor-placement ' + JSON.stringify({ v: 1, launch, ok: true }) + '\\n'); }
  if (${c.ignoreClose ? 'false' : 'true'} && fs.existsSync(close)) process.exit(0);
}, 5);
`);
  const t0 = Date.now(), steps: Step[] = [], at = () => Date.now() - t0;
  const runner = new HostRunner(async () => [], async (pid, force) => {
    steps.push({ at: at(), what: force ? 'kill forced' : 'kill graceful' });
    if (force) { try { process.kill(pid); } catch { /* already gone */ } } else await fs.writeFile(closeFile, '');
  });
  runner.placementTimeoutMs = 60_000;
  onTeardown(t, () => runner.stop(10));
  let lastPhase = '';
  runner.on('state', (s: { phase: string }) => { if (s.phase !== lastPhase) { lastPhase = s.phase; steps.push({ at: at(), what: `state ${s.phase}` }); } });
  steps.push({ at: at(), what: 'start request' });
  const starting = runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [hostFile], placement: { label: 'Right screen' } })
    .then(() => 'started', (error: Error) => `rejected: ${error.message}`);
  // Stop must reach a live host that has not answered yet: the start shows starting from its first step, before any child exists.
  for (let i = 0; i < 2000 && !await fs.access(spawnedFile).then(() => true, () => false); i++) await new Promise(resolve => setTimeout(resolve, 5));
  steps.push({ at: at(), what: 'host spawned' });
  const phaseAtStop = runner.state().phase;
  if (c.releaseWithStop) await fs.writeFile(releaseFile, '');
  steps.push({ at: at(), what: `stop request at ${phaseAtStop}${c.releaseWithStop ? ' with ready' : ''}` });
  // The real grace period, so a host that ignores the request is ended by the same forced kill the app uses.
  const stopping = runner.stop();
  const outcome = await starting;
  await stopping;
  steps.push({ at: at(), what: 'stop returned' });
  const hostExitCode = await fs.readFile(exitFile, 'utf8').then(Number, () => null);
  const last = runner.state().last;
  const trace = { build, case: c.name, phaseAtStop, outcome, final: runner.state().phase, hostExitCode, panelExitCode: last?.exitCode ?? null, forced: last?.forced ?? null, steps };
  if (process.env.XRB_STARTUP_TRACE_DIR) await fs.writeFile(path.join(process.env.XRB_STARTUP_TRACE_DIR, `${build}-${c.name}.json`), JSON.stringify(trace, null, 1));
  return trace;
}

for (const c of CASES) {
  test(`startup Stop ${c.name}: the host ends and the panel returns to idle`, { timeout: 60_000 }, async t => {
    const trace = await startupRun(t, c, process.env.XRB_STARTUP_BUILD ?? 'head');
    assert.equal(trace.final, 'idle');
    assert.equal(trace.forced, c.ignoreClose, 'a host that ignores the request is ended by force; one that exits when asked is not');
    if (c.ignoreClose) assert.equal(trace.hostExitCode, null, 'a host that ignores the request is killed before it exits on its own');
    else assert.equal(trace.hostExitCode, 0, 'a host that exits when asked exits with code 0');
    if (!c.releaseWithStop) assert.equal(trace.phaseAtStop, 'starting', 'Stop is sent while the panel reads starting');
    assert.ok(trace.steps.some(s => s.what.startsWith('stop request')), 'the Stop request is traced');
  });
}
