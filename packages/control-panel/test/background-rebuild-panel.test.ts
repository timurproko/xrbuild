// The Panel's side of background rebuilds (XR2-693 part 2): what idle means, what the keeper starts, how a person's
// action and a failure are handled. The app's build step is the test seam `executeBrowserBuild`; the content checks are real.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { EventHub } from '../src/http.ts';
import type { BackgroundKeeper } from '../src/background-rebuild.ts';
import { PreparationList } from '../src/preparations.ts';
import { Panel } from '../src/panel.ts';
import { JobIssue, type JobContext } from '../src/jobs.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

type Internals = {
  keeper: BackgroundKeeper | null;
  appsNeedingRebuild(): Promise<string[]>;
  preparingNativeRun: boolean;
  updateQueued: boolean;
  appRebuildReasons(p: unknown): Promise<string[]>;
  workspaceApps(): Promise<unknown[]>;
  backgroundStale(): Promise<{ key: string; label: string }[]>;
};
const writes = (text: string) => `import fs from 'node:fs'; fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', '<html><head></head><body>${text}</body></html>');`;
const area = 'app:projects/apps/demo';

async function workspaceLab(t: import('node:test').TestContext) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'background-rebuild' }));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const environment = { XRB_BACKGROUND_REBUILD: process.env.XRB_BACKGROUND_REBUILD };
  process.env.XRB_BACKGROUND_REBUILD = 'on';
  t.after(() => { if (environment.XRB_BACKGROUND_REBUILD === undefined) delete process.env.XRB_BACKGROUND_REBUILD; else process.env.XRB_BACKGROUND_REBUILD = environment.XRB_BACKGROUND_REBUILD; });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'projects/apps', 'demo');
  await fs.mkdir(core, { recursive: true });
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', scripts: { build: 'build' } }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', private: true, packageManager: 'pnpm@9.15.9', scripts: { build: 'node build.mjs' } }));
  await fs.writeFile(path.join(dir, 'build.mjs'), writes('demo'));
  await fs.writeFile(path.join(dir, 'src/main.js'), 'export const value = 1;');
  const panel = new Panel(core, workspace, new EventHub());
  const internals = panel as unknown as Internals;
  // The apps step is under test: the host, plugin and component entries have their own tests.
  Object.defineProperty(panel, 'preparations', { configurable: true, get: () => new PreparationList([]) });
  const state = { builds: 0, behavior: 'build' as 'build' | 'fail' | 'busy' | 'wait', entered: null as null | (() => void) };
  (panel.rebuild.browserBuild as unknown as { executeBrowserBuild: (p: { dir: string }, m: unknown, job: JobContext) => Promise<void> }).executeBrowserBuild = async (p, _m, job) => {
    state.builds++;
    if (state.behavior === 'fail') throw new Error('the bundler failed');
    if (state.behavior === 'busy') throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    if (state.behavior === 'wait') { state.entered?.(); await new Promise((_, reject) => job.signal!.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })); }
    execFileSync(process.execPath, ['build.mjs'], { cwd: p.dir, stdio: 'pipe' });
  };
  panel.startBackgroundRebuilds();
  t.after(() => panel.beginDisposal());
  // The keeper calls these through the rebuild feature, so the stand-ins are set on the feature, not on the panel.
  const rebuild = panel.rebuild as unknown as Internals;
  const keeper = () => internals.keeper!;
  const jobs = () => panel.jobs.list();
  return { panel, internals, rebuild, dir, lab: state, keeper, jobs, check: () => keeper().check() };
}

test('while idle, a stale app is rebuilt by a background job that shows in Jobs and in the log, with no action from a person', { timeout: 120000 }, async t => {
  const { rebuild, panel, internals, lab, jobs, check } = await workspaceLab(t);
  assert.deepEqual(await internals.appsNeedingRebuild(), ['Demo'], 'the app has never been built');
  await check();
  assert.equal(lab.builds, 1);
  const [job] = jobs();
  assert.deepEqual([job!.kind, job!.background, job!.state, job!.title], ['web-build', true, 'done', 'Background: build Demo']);
  assert.deepEqual(await rebuild.backgroundStale(), [], 'the build is current afterwards');
  const log = JSON.stringify((panel as unknown as { activity: { list(): unknown[] } }).activity.list());
  assert.match(log, /Background rebuild started: Demo\./);
  assert.match(log, /Background rebuild finished: Demo\./);
  await check();
  assert.equal(lab.builds, 1, 'a current app is not built again');
});

test('nothing starts while an app starts or runs, an Update waits for it, a person\'s job runs or Hands holds capture; it starts when they end', { timeout: 120000 }, async t => {
  const { panel, internals, lab, jobs, check } = await workspaceLab(t);
  const runner = panel.runner as unknown as { busy: boolean };
  const hands = panel.handSessions as unknown as { busy: boolean };
  const closers: (() => void)[] = [];
  const hold = (target: object, key: string, value: unknown) => {
    const own = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, get: () => value });
    closers.push(() => own ? Object.defineProperty(target, key, own) : delete (target as Record<string, unknown>)[key]);
  };
  const states: [string, () => void][] = [
    ['an app runs', () => hold(runner, 'busy', true)],
    ['an app starts', () => { internals.preparingNativeRun = true; closers.push(() => { internals.preparingNativeRun = false; }); }],
    ['a Hands session runs', () => hold(hands, 'busy', true)],
    ['an Update waits for the app to stop', () => { panel.updateFeature.setUpdateQueued(true); closers.push(() => { panel.updateFeature.setUpdateQueued(false); }); }],
  ];
  for (const [state, enter] of states) {
    enter();
    await check();
    assert.equal(lab.builds, 0, `no build while ${state}`);
    for (const close of closers.splice(0)) close();
  }
  const person = panel.jobs.start('package', 'apps/other', 'build package: Other', () => new Promise(resolve => setTimeout(resolve, 30)));
  await check();
  assert.equal(lab.builds, 0, 'no build while a job a person started runs');
  await panel.jobs.wait(person);
  await check();
  assert.equal(lab.builds, 1, 'it starts once everything has ended');
  assert.equal(jobs().filter(job => job.background).length, 1);
});

test('a person\'s action cancels the background job and is neither refused nor failed by it; the keeper does not count that as a failure', { timeout: 120000 }, async t => {
  const { panel, lab, jobs, check, keeper } = await workspaceLab(t);
  lab.behavior = 'wait';
  const entered = new Promise<void>(resolve => { lab.entered = resolve; });
  const pass = check();
  await entered;
  assert.equal(jobs()[0]!.state, 'running');
  await panel.yieldBackground();
  await pass;
  assert.equal(jobs()[0]!.state, 'cancelled');
  assert.equal(panel.jobs.active().length, 0, 'a person\'s guards see no job');
  lab.behavior = 'build';
  await check();
  assert.equal(lab.builds, 2, 'a cancelled job is not a failure: the next check builds it again');
  assert.equal(jobs().at(-1)!.state, 'done');
  keeper().close();
});

test('a failed background job is not retried until an input of its app changes, and is reported once in the log', { timeout: 120000 }, async t => {
  const { panel, dir, lab, jobs, check, keeper } = await workspaceLab(t);
  lab.behavior = 'fail';
  await check();
  await check();
  assert.equal(lab.builds, 1, 'the same inputs are not built again');
  assert.equal(jobs()[0]!.state, 'failed');
  assert.match(jobs()[0]!.lines.join('\n'), /Demo: Rebuild failed: the bundler failed/);
  assert.equal((JSON.stringify((panel as unknown as { activity: { list(): unknown[] } }).activity.list()).match(/Background rebuild of Demo failed/g) ?? []).length, 1);

  await fs.writeFile(path.join(dir, 'src/main.js'), 'export const value = 2;');
  keeper().touch(area);
  lab.behavior = 'build';
  await check();
  assert.equal(lab.builds, 2, 'an edit of the app\'s source tries it again');
  assert.equal(jobs().at(-1)!.state, 'done');
  keeper().close();
});

test('background rebuilds are off in a test run unless asked for, and the saved setting turns them off', { timeout: 120000 }, async t => {
  const { panel } = await workspaceLab(t);
  const home = await fs.realpath(await temporaryDirectory(t, { prefix: 'background-setting' }));
  const saved = { run: process.env.XRB_TEST_RUN, root: process.env.XRB_TEST_ROOT, forced: process.env.XRB_BACKGROUND_REBUILD };
  t.after(() => { for (const [key, value] of [['XRB_TEST_RUN', saved.run], ['XRB_TEST_ROOT', saved.root], ['XRB_BACKGROUND_REBUILD', saved.forced]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  process.env.XRB_TEST_RUN = 'token'; process.env.XRB_TEST_ROOT = home;
  delete process.env.XRB_BACKGROUND_REBUILD;
  assert.deepEqual(panel.backgroundRebuildState(), { enabled: false, forced: false }, 'a fixture defaults to off');
  assert.deepEqual(panel.setBackgroundRebuild(true), { enabled: true, forced: false });
  assert.deepEqual(panel.setBackgroundRebuild(false), { enabled: false, forced: false });
  process.env.XRB_BACKGROUND_REBUILD = 'on';
  assert.deepEqual(panel.backgroundRebuildState(), { enabled: true, forced: true }, 'the environment decides first');
});

/** Preparation entries as the Panel's own list orders them, each preparing only itself. */
function entries(prepared: string[], options: { restart?: boolean; during?: () => void } = {}) {
  const done = new Set<string>();
  const entry = (id: string, label: string, restart = false) => ({
    id, label, exclusive: true,
    check: async (request: { native?: boolean }) => done.has(id) || id === 'native' && !request.native ? { ready: true as const } : { ready: false as const, reason: `${label} are not current` },
    preparedBy: () => true,
    prepare: async (_request: unknown, ctx: JobContext) => { ctx.line(`prepare ${id}`); prepared.push(id); options.during?.(); done.add(id); return restart ? { restart: true } : {}; },
  });
  return new PreparationList<JobContext>([entry('services', 'application components', options.restart), entry('native', 'host and plugins')]);
}

test('each stale preparation entry is prepared by its own background job in list order, and the native step is skipped silently without build tools', { timeout: 120000 }, async t => {
  const { panel, jobs, check } = await workspaceLab(t);
  const prepared: string[] = [];
  const list = entries(prepared);
  Object.defineProperty(panel, 'preparations', { configurable: true, get: () => list });
  const desktop = (panel as unknown as { desktopSetup: { deps: { tools(): Promise<{ cmake?: string }> } } }).desktopSetup;
  desktop.deps.tools = async () => ({});
  await check();
  assert.deepEqual(prepared, ['services'], 'no cmake: the native step is skipped, with no job and no message');
  assert.deepEqual(jobs().filter(job => job.kind === 'host-rebuild').map(job => [job.title, job.background, job.state]), [['Background: application components', true, 'done']]);
  assert.doesNotMatch(JSON.stringify(jobs().map(job => job.lines)), /Desktop prerequisites/);

  desktop.deps.tools = async () => ({ cmake: 'cmake' });
  await check();
  assert.deepEqual(prepared, ['services', 'native']);
  assert.deepEqual(jobs().filter(job => job.kind === 'host-rebuild').map(job => job.title), ['Background: application components', 'Background: host and plugins']);
});

test('a components fingerprint change ends silently and the panel rebuilds the quiet inputs automatically', { timeout: 120000 }, async t => {
  const { rebuild, panel, internals, jobs, check, keeper } = await workspaceLab(t);
  rebuild.workspaceApps = async () => [];
  let attempts = 0;
  const list = entries([], { during: () => {
    if (++attempts === 1) throw new JobIssue('Embedded inputs changed during operation; retry', 'inputs-changed');
  } });
  Object.defineProperty(panel, 'preparations', { configurable: true, get: () => list });
  (panel as unknown as { desktopSetup: { deps: { tools(): Promise<object> } } }).desktopSetup.deps.tools = async () => ({});
  await check();
  const components = () => jobs().filter(job => job.title === 'Background: application components');
  assert.deepEqual(components().map(job => [job.state, job.superseded]), [['cancelled', true]]);
  assert.ok(components()[0]!.lines.some(line => line.startsWith('SUPERSEDED:')));
  const end = Date.now() + 8_000;
  while (components().at(-1)?.state !== 'done' && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(components().map(job => job.state), ['cancelled', 'done']);
  const log = JSON.stringify((panel as unknown as { activity: { list(): unknown[] } }).activity.list());
  assert.doesNotMatch(log, /Background rebuild of application components failed/);
  assert.match(log, /Background rebuild finished: application components/);
  keeper().close();
});

test('a background job that needs the panel restarted uses the quiet restart once, and a restart just made is not repeated', { timeout: 120000 }, async t => {
  const home = await fs.realpath(await temporaryDirectory(t, { prefix: 'background-restart' }));
  const saved = { run: process.env.XRB_TEST_RUN, root: process.env.XRB_TEST_ROOT };
  t.after(() => { for (const [key, value] of [['XRB_TEST_RUN', saved.run], ['XRB_TEST_ROOT', saved.root]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  process.env.XRB_TEST_RUN = 'token'; process.env.XRB_TEST_ROOT = home;
  const { panel, check } = await workspaceLab(t);
  const prepared: string[] = [];
  let list = entries(prepared, { restart: true });
  Object.defineProperty(panel, 'preparations', { configurable: true, get: () => list });
  (panel as unknown as { desktopSetup: { deps: { tools(): Promise<object> } } }).desktopSetup.deps.tools = async () => ({});
  let restarts = 0;
  (panel as unknown as { beginRestart(): void }).beginRestart = () => { restarts++; };
  await check();
  assert.equal(restarts, 1);
  list = entries(prepared, { restart: true });
  await check();
  assert.equal(restarts, 1, 'the same need straight after a restart is left to the person\'s Rebuild');
  assert.deepEqual(prepared, ['services']);
});

test('a restart a background job needs while the panel is busy stays owed and starts at the next idle check', { timeout: 120000 }, async t => {
  const home = await fs.realpath(await temporaryDirectory(t, { prefix: 'background-restart-owed' }));
  const saved = { run: process.env.XRB_TEST_RUN, root: process.env.XRB_TEST_ROOT };
  t.after(() => { for (const [key, value] of [['XRB_TEST_RUN', saved.run], ['XRB_TEST_ROOT', saved.root]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  process.env.XRB_TEST_RUN = 'token'; process.env.XRB_TEST_ROOT = home;
  const { panel, check } = await workspaceLab(t);
  let finished: (() => void) | null = null;
  const prepared: string[] = [];
  const list = entries(prepared, { restart: true, during: () => { finished = panel.personRequestStarted(); } });
  Object.defineProperty(panel, 'preparations', { configurable: true, get: () => list });
  (panel as unknown as { desktopSetup: { deps: { tools(): Promise<object> } } }).desktopSetup.deps.tools = async () => ({});
  let restarts = 0;
  (panel as unknown as { beginRestart(): void }).beginRestart = () => { restarts++; };
  await check();
  assert.equal(restarts, 0, 'a person\'s request was under way when the job ended: no restart yet');
  await check();
  assert.equal(restarts, 0, 'still busy');
  finished!();
  await check();
  assert.equal(restarts, 1, 'the owed restart starts at the next idle check, with no second job');
  assert.deepEqual(prepared, ['services'], 'one job ran');
  await check();
  assert.equal(restarts, 1);
});

test('a person\'s request under way is not idle, and a request that starts while the staleness check runs stops the job before it is admitted', { timeout: 120000 }, async t => {
  const { rebuild, panel, internals, lab, jobs, check } = await workspaceLab(t);
  const finished = panel.personRequestStarted();
  await check();
  assert.equal(lab.builds, 0, 'a request whose own busy flag is not set yet still counts');
  finished(); finished();
  const stale = rebuild.backgroundStale.bind(rebuild);
  let late: (() => void) | null = null;
  rebuild.backgroundStale = async () => { const pieces = await stale(); late = panel.personRequestStarted(); return pieces; };
  await check();
  assert.equal(lab.builds, 0, 'idle was read before the check; a request began during it, so no job is admitted');
  assert.equal(jobs().length, 0);
  late!();
  rebuild.backgroundStale = stale;
  await check();
  assert.equal(lab.builds, 1, 'it starts once the request has ended');
});

test('over HTTP: Cancel on a background job in Jobs cancels it without the "not running" error, and any other request from a person stops it first', { timeout: 120000 }, async t => {
  // The saved setting goes to this test's own folder: the run's shared home would switch background builds on for later files.
  const home = await fs.realpath(await temporaryDirectory(t, { prefix: 'background-http' }));
  const envBefore = { run: process.env.XRB_TEST_RUN, root: process.env.XRB_TEST_ROOT };
  t.after(() => { for (const [key, value] of [['XRB_TEST_RUN', envBefore.run], ['XRB_TEST_ROOT', envBefore.root]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  process.env.XRB_TEST_RUN = 'token'; process.env.XRB_TEST_ROOT = home;
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'] } }), panel = f.server.panel as any;
  const hold = () => panel.jobs.start('web-build', 'launcher', 'Background: build Launcher', (ctx: JobContext) => new Promise((_, reject) => ctx.signal!.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })), null, null, null, { background: true });
  const first = hold();
  const cancelled = await f.request('POST', `/api/jobs/${first.id}/cancel`);
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  await panel.jobs.wait(first);
  assert.equal(first.state, 'cancelled');
  assert.equal(first.cancelledByPerson, true, 'Cancel in Jobs is marked, so the keeper holds the piece');
  const second = hold();
  const saved = await f.request('POST', '/api/background-rebuild', { enabled: true });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.equal(second.state, 'cancelled', 'a person\'s request found no background job still running');
  assert.equal(second.cancelledByPerson, undefined, 'a job another action stopped is not held');
  // A late keepalive report from a stopped run is no person's action, whatever its validation answers.
  const third = hold();
  const late = await fetch(new URL('/api/headset/frame', f.server.url), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'a-stopped-run', stage: 'frame' }),
  });
  assert.ok(late.status >= 400, 'the report is refused as before: ' + late.status);
  assert.ok(['queued', 'running'].includes(third.state), 'a headset frame report leaves a background job alive: ' + third.state);
  panel.jobs.cancel(third.id);
  await panel.jobs.wait(third);
});

// XR2-704 review: a file that cannot be read for the moment (EBUSY, EMFILE) is not an input change and not a failed build.
const busyFile = () => Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });

test('a read error during the staleness check keeps a failed build held and the app comes back without an edit', { timeout: 120000 }, async t => {
  const { rebuild, internals, lab, check, jobs } = await workspaceLab(t);
  lab.behavior = 'fail';
  await check();
  assert.equal(lab.builds, 1);
  const real = rebuild.appRebuildReasons.bind(rebuild);
  let unreadable = true;
  rebuild.appRebuildReasons = async p => { if (unreadable) { unreadable = false; throw busyFile(); } return real(p); };
  await check();
  assert.equal(unreadable, false, 'the unreadable read happened inside the check');
  await check();
  assert.equal(lab.builds, 1, 'the failure is still held: the read error is no input change');
  assert.equal(jobs().length, 1);
});

test('a read error during a background job\'s own recheck is no failure: nothing is held and the next check builds', { timeout: 120000 }, async t => {
  const { rebuild, internals, lab, check, jobs, panel } = await workspaceLab(t);
  const real = rebuild.appRebuildReasons.bind(rebuild);
  let calls = 0;
  rebuild.appRebuildReasons = async p => { if (++calls === 2) throw busyFile(); return real(p); };
  await check();
  assert.equal(calls >= 2, true, 'the second read, inside the job, failed');
  assert.equal(lab.builds, 0, 'no build ran');
  assert.doesNotMatch(JSON.stringify((panel as unknown as { activity: { list(): unknown[] } }).activity.list()), /Background rebuild of Demo failed/);
  await check();
  assert.equal(lab.builds, 1, 'the unchecked app is built at the next check without an edit');
  assert.equal(jobs().at(-1)!.state, 'done');
});

test('a file error after the build began is a failure like any other: it is held until an input changes (XR2-704 review)', { timeout: 120000 }, async t => {
  const { lab, check, jobs } = await workspaceLab(t);
  lab.behavior = 'busy';
  await check();
  await check();
  assert.equal(lab.builds, 1, 'the failed build is not repeated');
  assert.equal(jobs().at(-1)!.state, 'failed');
});

test('a status read that could not read an app keeps its last reasons for seconds, not for the cached minute (XR2-704 review)', { timeout: 120000 }, async t => {
  const { rebuild, internals, check } = await workspaceLab(t);
  const status = (internals as unknown as { appStatus: { at: number; stale: boolean; reading: Promise<void> | null } }).appStatus;
  assert.deepEqual(await internals.appsNeedingRebuild(), ['Demo']);
  await check();
  const real = rebuild.appRebuildReasons.bind(rebuild);
  let unreadable = true;
  rebuild.appRebuildReasons = async p => { if (unreadable) throw busyFile(); return real(p); };
  status.stale = true;
  assert.deepEqual(await internals.appsNeedingRebuild(), ['Demo'], 'the last reasons stay while the read fails');
  unreadable = false;
  status.at -= 6000;
  assert.deepEqual(await internals.appsNeedingRebuild(), [], 'the first poll after the retry interval already answers with the fresh result');
});
