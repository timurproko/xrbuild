/**
 * Explicit, disposable Rebuild speed measurement. Not part of the test suite.
 *
 * Copies the core inputs of the checkout it is started from (embedded/, packages/, native/, tools/, templates/ and the
 * root pins) into <root>/core, uses <root>/workspace as the workspace and drives the same recipe as an explicit Rebuild
 * (panel.ts preparation list, action 'rebuild'): the checks, application components when they need building
 * (setupEmbeddedServices) and, when the freshness check Run trusts reports them missing or outdated
 * (resolvedHostFreshness), the host with the selected plugins in the native builder worker (rebuildHostInWorker), or,
 * when only a plugin's native-rebuild contribution is not current (staleContributions), that contribution alone.
 * The panel code is imported from the checkout; only the copy is passed as `core`. Step times are read from the
 * duration lines the recipe writes to its job log (src/step-timing.ts), so they are the numbers a Rebuild reports.
 *
 *   XRB_BENCH_ROOT=<new empty disposable folder> node packages/control-panel/test/fixtures/rebuild-bench.ts
 *
 * Cases (stable: follow-up changes compare against them):
 *   1 first build           empty workspace
 *   2 nothing changed       the same inputs again
 *   3 plugin file changed   one comment line appended to embedded/plugins/publisher-webxr/src/local-service.mjs
 *   4 app file changed      one comment line appended to embedded/projects/core/launcher/src/catalog.js
 *   5 host source changed   one comment line appended to native/host/src/app_icon.cpp
 * Each case runs XRB_BENCH_RUNS times (default 3; case 1 in a new workspace each time) and reports the median.
 * XRB_BENCH_CASES selects cases (for example 2,3). XRB_BENCH_NATIVE_DEPS names a folder holding the fetched core native
 * libraries (cef/, nlohmann/); otherwise the checkout's .cache/native-deps/ or a fetched generation under the user workspace's
 * build/native-deps/ is used; it is copied into the core copy (about 0.6 GB), because Rebuild refuses links there. Without a native toolchain or those libraries the host step
 * and case 5 are skipped and the output says why. XRB_BENCH_OUT names a JSON result file outside the root.
 * XRB_BENCH_KEEP=1 keeps <root>; otherwise it is deleted at the end. XRB_REBUILD_SCOPE=units measures per-package
 * fingerprints (the development panel's default), whole one fingerprint for everything (the user panel's); without
 * it the benchmark runs `whole`, as the user panel does. The header names the scope.
 *
 * After application components, the panel's own plugin services reload runs (Panel `refreshPluginServices`, with the
 * in-place swap of plugin-services-hot-reload: the previous generation's services are closed, the new generation's
 * are loaded) and is reported as the `plugin services reload` part, as a Rebuild's job log writes it. Once per
 * benchmark run, after the cases, `panel restart` times what the restart that reload replaces costs: a new panel
 * process on the last workspace, from its spawn until its first `/api/panel` answer (after loadInitialServices), the
 * same steps a restarted panel takes before its page can reload. `panel handoff gap` then measures the interval from the
 * last successful old-instance ping to the first successful replacement-instance ping through the public front, and
 * counts failed probes. XRB_BENCH_RESTART=0 skips both.
 *
 * Output: a header (machine, Node, real-time virus scanning), then per case one Markdown table with a row per step
 * label in order of appearance (top-level steps in bold, their parts indented) and one column per run plus the median,
 * in seconds. The benchmark never writes to the checkout it runs from: it refuses a root inside it and checks
 * `git status` and the native library folder before and after.
 */
import { execFileSync, spawn } from 'node:child_process';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runProcess, type JobContext } from '../../src/jobs.ts';
import { embeddedServiceReadiness, setupEmbeddedServices } from '../../src/service-artifacts.ts';
import { findCmake, resolvedHostFreshness, visualStudioGenerator } from '../../src/host-build.ts';
import { rebuildHostInWorker } from '../../src/host-build-worker.ts';
import { staleContributions } from '../../src/plugin-native-rebuild.ts';
import { workspaceDir } from '../../src/env.ts';
import { rebuildScope } from '../../src/embedded-inputs.ts';
import { parseDurationLine, rebuildSummaryLine, timed, type StepDuration } from '../../src/step-timing.ts';
import { Panel } from '../../src/panel.ts';
import { EventHub } from '../../src/http.ts';
import { createHandoffSupervisor } from '../../src/panel-handoff.ts';

const CHECKOUT = path.resolve(import.meta.dirname, '../../../..');
const ROOT = process.env.XRB_BENCH_ROOT ? path.resolve(process.env.XRB_BENCH_ROOT) : '';
if (!ROOT) throw new Error('Set XRB_BENCH_ROOT to a new, empty, disposable folder outside the checkout');
const inside = (parent: string, child: string) => { const relative = path.relative(parent.toLowerCase(), child.toLowerCase()); return !relative || !relative.startsWith('..') && !path.isAbsolute(relative); };
if (inside(CHECKOUT, ROOT)) throw new Error(`XRB_BENCH_ROOT must be outside the checkout (${CHECKOUT})`);
const RUNS = Number(process.env.XRB_BENCH_RUNS ?? '3');
if (!Number.isInteger(RUNS) || RUNS < 1) throw new Error('XRB_BENCH_RUNS must be a positive integer');
const OUT = process.env.XRB_BENCH_OUT ? path.resolve(process.env.XRB_BENCH_OUT) : null;
if (OUT && (inside(CHECKOUT, OUT) || inside(ROOT, OUT))) throw new Error('XRB_BENCH_OUT must be outside the checkout and the root');

interface Case { id: number; title: string; edit?: string; compiles?: boolean }
const CASES: Case[] = [
  { id: 1, title: 'first build' },
  { id: 2, title: 'nothing changed' },
  { id: 3, title: 'plugin file changed', edit: 'embedded/plugins/publisher-webxr/src/local-service.mjs' },
  { id: 4, title: 'app file changed', edit: 'embedded/projects/core/launcher/src/catalog.js' },
  { id: 5, title: 'host source changed', edit: 'native/host/src/app_icon.cpp', compiles: true },
];
const selected = process.env.XRB_BENCH_CASES ? new Set(process.env.XRB_BENCH_CASES.split(',').map(Number)) : null;
const COPIED = ['embedded', 'packages', 'native', 'tools', 'templates', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json'];

await fs.mkdir(ROOT, { recursive: true });
if ((await fs.readdir(ROOT)).length) throw new Error('XRB_BENCH_ROOT must be empty');
const core = path.join(ROOT, 'core'), logs = path.join(ROOT, 'logs');
await fs.mkdir(logs);

// ---------------------------------------------------------------------------------------------------------------
// Environment: machine, toolchain, native libraries, and the state the run must leave unchanged.
// ---------------------------------------------------------------------------------------------------------------
const git = (...args: string[]) => execFileSync('git', args, { cwd: CHECKOUT, encoding: 'utf8', windowsHide: true });
function realtimeScanning(): string {
  if (process.platform !== 'win32') return 'not Windows';
  try {
    const value = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-MpComputerStatus).RealTimeProtectionEnabled'], { encoding: 'utf8', windowsHide: true, timeout: 30_000 }).trim();
    return value === 'True' ? 'Microsoft Defender real-time protection on' : value === 'False' ? 'Microsoft Defender real-time protection off' : `unknown (${value || 'no answer'})`;
  } catch (error) { return `unknown (${(error as Error).message.split('\n')[0]})`; }
}
const nativeLibraries = (dir: string) => ['cef/Release/libcef.dll', 'cef/cmake/FindCEF.cmake', 'cef/.fetched-sha256', 'nlohmann/nlohmann/json.hpp'].every(file => statSync(path.join(dir, file), { throwIfNoEntry: false })?.isFile());
function findNativeLibraries(): { dir: string | null; reason: string } {
  const pins = JSON.parse(readFileSync(path.join(CHECKOUT, 'tools/fetch-deps/deps.lock.json'), 'utf8')) as Record<string, string>;
  const matches = (dir: string) => nativeLibraries(dir) && readFileSync(path.join(dir, 'cef/.fetched-sha256'), 'utf8').trim() === pins['archive:cef'];
  if (process.env.XRB_BENCH_NATIVE_DEPS) {
    const dir = path.resolve(process.env.XRB_BENCH_NATIVE_DEPS);
    return matches(dir) ? { dir, reason: 'XRB_BENCH_NATIVE_DEPS' } : { dir: null, reason: `XRB_BENCH_NATIVE_DEPS (${dir}) does not hold the pinned core native libraries` };
  }
  const candidates = [path.join(CHECKOUT, '.cache', 'native-deps')], cache = path.join(workspaceDir(), 'build', 'native-deps');
  try {
    for (const owner of readdirSync(cache).sort()) for (const generation of readdirSync(path.join(cache, owner)).filter(name => name.startsWith('n-')).sort()) candidates.push(path.join(cache, owner, generation));
  } catch { /* no fetched generation in the user workspace */ }
  const dir = candidates.find(matches) ?? null;
  return dir ? { dir, reason: 'found' } : { dir: null, reason: `the pinned core native libraries are not fetched (looked in ${candidates.join(', ')}); run pnpm fetch-deps` };
}
/** Names, sizes and modification times of a folder: equal before and after means nothing was written there. */
function treeStamp(dir: string): string {
  const hash = createHash('sha256');
  const visit = (current: string) => {
    for (const name of readdirSync(current).sort()) {
      const file = path.join(current, name), stat = statSync(file);
      hash.update(`${path.relative(dir, file)}\0${stat.size}\0${stat.mtimeMs}\0`);
      if (stat.isDirectory()) visit(file);
    }
  };
  visit(dir); return hash.digest('hex');
}

const cmake = findCmake();
const generator = cmake ? visualStudioGenerator(cmake) : null;
const libraries = findNativeLibraries();
const hostSkip = !cmake ? 'no native toolchain (cmake with Visual Studio C++) was found'
  : !libraries.dir ? libraries.reason : null;
const statusBefore = git('status', '--porcelain', '--untracked-files=all');
const librariesBefore = libraries.dir ? treeStamp(libraries.dir) : null;

const header = [
  `Rebuild benchmark — ${new Date().toISOString()}`,
  `Machine: ${os.cpus()[0]?.model.trim()} (${os.cpus().length} logical cores), ${(os.totalmem() / 2 ** 30).toFixed(0)} GB RAM, ${os.type()} ${os.release()}`,
  `Node ${process.version}; virus scanning: ${realtimeScanning()}`,
  `Checkout: ${CHECKOUT} at ${git('rev-parse', '--short', 'HEAD').trim()}${statusBefore ? ' (with local changes)' : ''}`,
  `Toolchain: ${cmake ? `${generator} (${cmake})` : 'none'}`,
  `Native libraries: ${libraries.dir ?? 'none'}`,
  `Runs per case: ${RUNS}`,
  `Rebuild scope: ${rebuildScope()} (XRB_REBUILD_SCOPE; units is the development panel's default, whole the user panel's)`,
];
for (const line of header) console.log(line);
if (hostSkip) console.log(`Skipped: the host and plugins step and case 5, because ${hostSkip}.`);

// ---------------------------------------------------------------------------------------------------------------
// The disposable core copy. Only files Git would carry (tracked or untracked, never ignored) are copied.
// ---------------------------------------------------------------------------------------------------------------
const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...COPIED).split('\0').filter(Boolean);
for (const relative of [...new Set(files)]) {
  const from = path.join(CHECKOUT, relative), to = path.join(core, relative);
  if (!statSync(from, { throwIfNoEntry: false })?.isFile()) continue; // deleted in the working tree
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(from, to);
}
// The fetched native libraries are copied, not linked: Rebuild refuses links under .cache/native-deps/.
if (libraries.dir) await fs.cp(libraries.dir, path.join(core, '.cache', 'native-deps'), { recursive: true, force: false, errorOnExist: true });
console.log(`Core copy: ${files.length} files${libraries.dir ? ' and the native libraries' : ''} in ${core}`);

// ---------------------------------------------------------------------------------------------------------------
// One Rebuild: the recipe of panel.ts `preparations` for an explicit Rebuild (action 'rebuild', native).
// ---------------------------------------------------------------------------------------------------------------
interface RunResult { steps: StepDuration[]; totalMs: number; log: string }
const embeddedDeclared = statSync(path.join(core, 'embedded/package.json'), { throwIfNoEntry: false })?.isFile() ?? false;

// One panel per workspace keeps the services it loaded, so the next reload swaps them as the running panel does.
let reloader: { workspace: string; panel: Panel } | null = null;
async function reloadPluginServices(workspace: string, line: (text: string) => void): Promise<void> {
  if (reloader?.workspace !== workspace) reloader = { workspace, panel: new Panel(core, workspace, new EventHub()) };
  const panel = reloader.panel as unknown as { refreshPluginServices(): Promise<void>; packagers: { found: unknown[] }; publishers: { found: unknown[] } };
  // A fallback (the panel would restart) is reported, not measured as a success.
  await panel.refreshPluginServices().catch((error: Error) => { throw new Error(`plugin services reload fell back to a restart: ${error.message}`); });
  line(`Plugin services loaded: ${panel.packagers.found.length} packagers, ${panel.publishers.found.length} publishers.`);
}

async function rebuild(workspace: string, name: string): Promise<RunResult> {
  const lines: string[] = [], steps: StepDuration[] = [];
  const line = (text: string) => { lines.push(text); };
  const ctx: JobContext = { line, async run(cmd, args, options) {
    line(`> ${[cmd, ...args].map(arg => /\s/.test(arg) ? `"${arg}"` : arg).join(' ')}`);
    const code = await runProcess(cmd, args, line, options);
    if (code !== 0) throw new Error(`exit code ${code}`);
  } };
  const log = path.join(logs, `${name}.log`), start = performance.now();
  try {
    // The panel's checks: application components (readiness), the host and plugins (nativeRebuildNeeded) and, when
    // those are current, the plugins' native-rebuild contributions.
    const { services, native, contributions } = await timed(line, 'checks', async () => {
      const services = await embeddedServiceReadiness(core, workspace);
      const fresh = hostSkip ? null : await resolvedHostFreshness(core, workspace);
      const native = !!fresh && (!fresh.exists || fresh.outdated);
      return { services, native, contributions: hostSkip || native ? [] : await staleContributions(core, workspace) };
    }, steps);
    if (embeddedDeclared && (services.needsBuild || !services.installed))
      await timed(line, 'application components', async () => {
        await setupEmbeddedServices(core, workspace, ctx);
        await timed(line, 'plugin services reload', () => reloadPluginServices(workspace, line));
      }, steps);
    else line('Application components are current: skipped.');
    if (native) await timed(line, 'host and plugins', () => rebuildHostInWorker(core, workspace, ctx, { cmake: cmake!, generator: generator! }), steps);
    else if (!hostSkip) {
      line('Host and plugins are current: skipped.');
      if (contributions.length) await timed(line, 'host and plugins', () => rebuildHostInWorker(core, workspace, ctx, { cmake: cmake!, generator: generator!, contributionsOnly: true }), steps);
    }
  } catch (error) {
    await fs.writeFile(log, lines.join('\n'));
    throw new Error(`${name} failed: ${(error as Error).message}\n${lines.slice(-30).join('\n')}\nFull log: ${log}`);
  }
  const totalMs = performance.now() - start;
  line(rebuildSummaryLine(totalMs, steps));
  await fs.writeFile(log, lines.join('\n'));
  // Every duration line in log order, regrouped so each top-level step comes before the parts it wrote (a step's line
  // is written when it ends, after its parts).
  const ordered: StepDuration[] = [];
  let parts: StepDuration[] = [];
  for (const step of lines.map(parseDurationLine)) {
    if (!step) continue;
    if (TOP.has(step.label)) { ordered.push(step, ...parts); parts = []; } else parts.push(step);
  }
  return { steps: [...ordered, ...parts], totalMs, log };
}

async function appendLine(relative: string, text: string) {
  const file = path.join(core, relative);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`The benchmark edits ${relative}, which the core no longer has; choose a new file and document the case change`);
  const separator = (await fs.readFile(file, 'utf8')).endsWith('\n') ? '' : '\n';
  await fs.appendFile(file, `${separator}${text}\n`);
}

// ---------------------------------------------------------------------------------------------------------------
// Cases, runs and the report.
// ---------------------------------------------------------------------------------------------------------------
const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };
const s = (ms: number | undefined) => ms === undefined ? '—' : (ms / 1000).toFixed(1);
const TOP = new Set(['checks', 'application components', 'host and plugins']);
interface CaseResult { id: number; title: string; skipped?: string; runs: RunResult[] }
const results: CaseResult[] = [];
let workspace = path.join(ROOT, 'workspace');

function table(result: CaseResult): string {
  const labels: string[] = [];
  for (const run of result.runs) for (const step of run.steps) if (!labels.includes(step.label)) labels.push(step.label);
  const sum = (run: RunResult, label: string) => { const found = run.steps.filter(step => step.label === label); return found.length ? found.reduce((total, step) => total + step.ms, 0) : undefined; };
  const head = `| Step | ${result.runs.map((_, index) => `Run ${index + 1}`).join(' | ')} | Median |`;
  const rows = labels.map(label => {
    const values = result.runs.map(run => sum(run, label));
    const present = values.filter((value): value is number => value !== undefined);
    const name = TOP.has(label) ? `**${label}**` : `&nbsp;&nbsp;${label}`;
    return `| ${name} | ${values.map(s).join(' | ')} | ${present.length === values.length ? s(median(present)) : '—'} |`;
  });
  const totals = result.runs.map(run => run.totalMs);
  rows.push(`| **total** | ${totals.map(s).join(' | ')} | ${s(median(totals))} |`);
  return [`### Case ${result.id}: ${result.title}`, '', head, `| --- | ${result.runs.map(() => '---:').join(' | ')} | ---: |`, ...rows].join('\n');
}

/** A new panel process on `workspace`: spawn until its first `/api/panel` answer, in milliseconds. */
async function panelRestart(workspace: string): Promise<number> {
  const port = await new Promise<number>((resolve, reject) => { const probe = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => { const { port } = probe.address() as net.AddressInfo; probe.close(() => resolve(port)); }); });
  const server = pathToFileURL(path.join(CHECKOUT, 'packages/control-panel/src/server.ts')).href;
  // The steps launch() takes before it listens, without the single-instance probe or a browser.
  const script = `const { createServer } = await import(${JSON.stringify(server)});
const s = createServer({ port: ${port}, repo: ${JSON.stringify(core)}, workspace: ${JSON.stringify(workspace)}, recordingsRoot: ${JSON.stringify(path.join(workspace, 'test-profile'))} });
process.env.XRB_CORE ??= s.panel.repo;
await s.panel.loadInitialServices(); await s.managedTools.prepareConfigured();
s.server.listen(${port}, '127.0.0.1');`;
  const start = performance.now();
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, env: { ...process.env, XRB_HOME: workspace }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '', exited: number | null = null;
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.once('exit', code => { exited = code ?? -1; });
  try {
    for (;;) {
      if (exited !== null) throw new Error(`the panel exited (${exited}) before it answered: ${stderr.trim().split('\n').slice(-5).join(' | ')}`);
      if (performance.now() - start > 120_000) throw new Error('the panel did not answer within 120 s');
      const answered = await fetch(`http://127.0.0.1:${port}/api/panel`).then(response => response.ok, () => false);
      if (answered) return performance.now() - start;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  } finally {
    child.kill();
    if (exited === null) await new Promise(resolve => child.once('exit', resolve));
  }
}

async function panelHandoff(workspace: string): Promise<{ gapMs: number; failures: number }> {
  const port = await new Promise<number>((resolve, reject) => { const probe = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => { const address = probe.address() as net.AddressInfo; probe.close(() => resolve(address.port)); }); });
  const origin = `http://127.0.0.1:${port}`;
  const home = process.env.XRB_HOME, local = process.env.LOCALAPPDATA;
  const snapshot = process.env.XRB_DEV_SNAPSHOT, identity = process.env.XRB_DEV_IDENTITY_STORE;
  process.env.XRB_HOME = workspace;
  process.env.LOCALAPPDATA = path.join(ROOT, 'local-data');
  delete process.env.XRB_DEV_SNAPSHOT;
  delete process.env.XRB_DEV_IDENTITY_STORE;
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace, projects: workspace });
  try {
    await supervisor.start();
    const before = await fetch(`${origin}/api/ping`).then(response => response.json()) as { instanceId: string };
    const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
    if (!restart.ok) throw new Error(`Restart refused with HTTP ${restart.status}`);
    let lastOld = performance.now(), failures = 0;
    const deadline = performance.now() + 120_000;
    while (performance.now() < deadline) {
      try {
        const response = await fetch(`${origin}/api/ping`, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) failures++;
        else {
          const ping = await response.json() as { instanceId: string };
          const now = performance.now();
          if (ping.instanceId !== before.instanceId) return { gapMs: now - lastOld, failures };
          lastOld = now;
        }
      } catch { failures++; }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`The replacement did not answer within 120 s (${failures} failed probes)`);
  } finally {
    await supervisor.close();
    if (home === undefined) delete process.env.XRB_HOME; else process.env.XRB_HOME = home;
    if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local;
    if (snapshot === undefined) delete process.env.XRB_DEV_SNAPSHOT; else process.env.XRB_DEV_SNAPSHOT = snapshot;
    if (identity === undefined) delete process.env.XRB_DEV_IDENTITY_STORE; else process.env.XRB_DEV_IDENTITY_STORE = identity;
  }
}

let failure: unknown = null;
let restartMs: number | null = null, handoff: { gapMs: number; failures: number } | null = null;
let restartSkipped: string | null = process.env.XRB_BENCH_RESTART === '0' ? 'XRB_BENCH_RESTART=0' : null;
let handoffSkipped: string | null = restartSkipped;
try {
  for (const benchCase of CASES) {
    if (selected && !selected.has(benchCase.id)) continue;
    if (benchCase.compiles && hostSkip) { results.push({ id: benchCase.id, title: benchCase.title, skipped: hostSkip, runs: [] }); console.log(`Case ${benchCase.id} skipped: ${hostSkip}.`); continue; }
    const result: CaseResult = { id: benchCase.id, title: benchCase.title, runs: [] };
    for (let run = 1; run <= RUNS; run++) {
      if (benchCase.id === 1) {
        // A new, empty workspace for every first build; the last one stays for the cases after it.
        await fs.rm(workspace, { recursive: true, force: true });
        workspace = path.join(ROOT, `workspace-${run}`);
        await fs.mkdir(workspace);
      } else await fs.mkdir(workspace, { recursive: true });
      // A different comment line each run, so every run of an editing case sees a changed input.
      if (benchCase.edit) await appendLine(benchCase.edit, `// rebuild-bench case ${benchCase.id} run ${run}`);
      process.stdout.write(`Case ${benchCase.id} (${benchCase.title}) run ${run}/${RUNS}… `);
      const measured = await rebuild(workspace, `case${benchCase.id}-run${run}`);
      result.runs.push(measured);
      console.log(`${s(measured.totalMs)} s`);
    }
    results.push(result);
  }
  if (!restartSkipped) {
    process.stdout.write('Panel restart… ');
    restartMs = await panelRestart(workspace).catch((error: Error) => { restartSkipped = error.message; return null; });
    console.log(restartMs === null ? `not measured: ${restartSkipped}` : `${s(restartMs)} s`);
    process.stdout.write('Panel handoff gap… ');
    handoff = await panelHandoff(workspace).catch((error: Error) => { handoffSkipped = error.message; return null; });
    console.log(handoff ? `${s(handoff.gapMs)} s, ${handoff.failures} failed probes` : `not measured: ${handoffSkipped}`);
  }
  const restartLine = restartMs !== null ? `Panel restart (spawn until the first /api/panel answer, once): ${s(restartMs)} s. A Rebuild that reloads plugin services in place does not pay it.` : `Panel restart: not measured (${restartSkipped}).`;
  const handoffLine = handoff ? `Panel handoff gap (last old ping to first new ping, once): ${s(handoff.gapMs)} s; ${handoff.failures} failed probes.` : `Panel handoff gap: not measured (${handoffSkipped}).`;
  const report = [header.join('\n'), hostSkip ? `Skipped: the host and plugins step and case 5, because ${hostSkip}.` : '', ...results.map(result => result.skipped ? `### Case ${result.id}: ${result.title}\n\nSkipped: ${result.skipped}.` : table(result)), restartLine, handoffLine].filter(Boolean).join('\n\n');
  console.log(`
${report}
`);
} catch (error) { failure = error; }

// The services the last reload loaded release what they hold before the root is deleted.
if (reloader) {
  const loaded = reloader.panel as unknown as { packagers: { found: Array<{ packager: { close?: () => unknown } }> }; publishers: { found: Array<{ publisher: { close?: () => unknown } }> } };
  await Promise.allSettled([...loaded.packagers.found.map(f => f.packager), ...loaded.publishers.found.map(f => f.publisher)].map(service => service.close?.()));
}
const statusAfter = git('status', '--porcelain', '--untracked-files=all');
const checkoutUnchanged = statusAfter === statusBefore, librariesUnchanged = !libraries.dir || treeStamp(libraries.dir) === librariesBefore;
console.log(`Checkout unchanged: ${checkoutUnchanged ? 'yes' : 'NO'}; native libraries unchanged: ${librariesUnchanged ? 'yes' : 'NO'}`);
if (!checkoutUnchanged) {
  // Name what differs (a file edited by hand during the run shows up here too).
  const before = new Set(statusBefore.split('\n')), after = new Set(statusAfter.split('\n'));
  for (const entry of [...new Set([...before, ...after])].filter(entry => entry && before.has(entry) !== after.has(entry))) console.log(`  git status ${before.has(entry) ? 'before' : 'after'}: ${entry}`);
}
if (OUT) await fs.writeFile(OUT, JSON.stringify({ header, hostSkip, failure: failure ? String((failure as Error).message ?? failure) : null, results: results.map(result => ({ ...result, runs: result.runs.map(run => ({ totalMs: run.totalMs, steps: run.steps })) })), panelRestartMs: restartMs, panelHandoff: handoff, handoffSkipped, checkoutUnchanged, librariesUnchanged }, null, 2));
if (process.env.XRB_BENCH_KEEP === '1') console.log(`Kept ${ROOT}`);
else await fs.rm(ROOT, { recursive: true, force: true });
if (failure) { console.error((failure as Error).message ?? failure); process.exitCode = 1; }
if (!checkoutUnchanged || !librariesUnchanged) process.exitCode = 1;
// Panel timers (maintenance, watchers) would keep the benchmark alive after its report.
process.exit();
