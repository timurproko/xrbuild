import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer as createPreparer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort, type RunState } from '../src/host-runner.ts';
import { fixture, git } from './helpers/update-fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { PRESS_REVIEW_UPDATE } from './helpers/update-review.ts';

async function until(predicate: () => unknown | Promise<unknown>, reason: string) {
  for (let i = 0; i < 160; i++) { if (await predicate()) return; await sleep(100); }
  assert.fail(reason);
}

async function activationFixture(t: TestContext, { coreAdvances = true, prepareReplacement, finishWorkspace, debug = false } : {
  coreAdvances?: boolean;
  prepareReplacement?(server: ReturnType<typeof createServer>, workspace: string): Promise<void>;
  finishWorkspace?: Promise<void>;
  /** Ships the Debug plugin in the core, so a Desktop app's settings have their Debug section. */
  debug?: boolean;
} = {}) {
  let close = async () => {};
  onTeardown(t, () => close());
  const f = await fixture(t), port = await freePort();
  if (debug) {
    for (const dir of ['embedded/plugins/debug', 'packages/charts/src']) await fs.cp(path.join(REPO, dir), path.join(f.core.publisher, dir), { recursive: true });
    git(f.core.publisher, 'add', '.'); git(f.core.publisher, 'commit', '-qm', 'debug plugin'); git(f.core.publisher, 'push', '-q', 'origin', 'HEAD:main');
    git(f.core.checkout, 'pull', '-q', '--ff-only');
  }
  const builds: string[] = [], posts: string[] = [], stopped: number[] = [];
  let oldRestarts = 0, replacementRestarts = 0, replacement: ReturnType<typeof createServer> | undefined;
  const make = () => {
    const server = createServer({ repo: f.core.checkout, workspace: f.workspace.checkout, port, developerMode: true });
    // The page's Update reads the desktop setup checklist first; a ready one lets it start.
    server.panel.desktopSetup = { isBusy: async () => false, check: async () => ({ canBuild: true }) } as never;
    server.panel.updateDeps = { git: f.runner, outputsReady: async scope => builds.includes(scope),
      rebuild: async (_pluginsOnly, _ctx, scope) => {
        if (scope === 'workspace') await finishWorkspace;
        builds.push(scope!); return [];
      },
      // A core with embedded plugins (debug) has Update run the core's component preparation script, which this core lacks.
      setupServices: async () => {} };
    server.server.on('request', req => { if (req.method === 'POST' && req.url === '/api/restart') posts.push(server.panel.instanceId); });
    return server;
  };
  const listen = (server: ReturnType<typeof createServer>) => new Promise<void>((resolve, reject) => {
    server.server.once('error', reject);
    server.server.listen(port, '127.0.0.1', resolve);
  });
  const original = make();
  const runner = original.panel.runner as unknown as { s: RunState; stop(): Promise<void>; emit(name: string, value: unknown): void };
  const setRun = (startedMs: number | null) => {
    runner.s = { ...runner.s, startedMs, projectId: startedMs ? 'fixture' : null, phase: startedMs ? 'running' : 'idle' };
    runner.emit('state', runner.s);
  };
  runner.stop = async () => { if (runner.s.startedMs) stopped.push(runner.s.startedMs); setRun(null); };
  let switching: Promise<void> | undefined;
  function replace() {
    return switching ??= (async () => {
      await original.close();
      replacement = make(); replacement.panel.onRestart = () => { replacementRestarts++; };
      await prepareReplacement?.(replacement, f.workspace.checkout);
      await replacement.panel.updateFeature.resumeActivatedWorkspace();
      await listen(replacement);
    })();
  }
  original.panel.onRestart = () => { oldRestarts++; void replace(); };
  close = async () => { await original.close(); await switching; await replacement?.close(); };
  await listen(original);
  const url = original.url;
  const request = async (route: string, body?: object) => fetch(new URL(route, url), body ? { method: 'POST', headers: {
    origin: new URL(url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  if (coreAdvances) await f.core.publish();
  git(f.workspace.checkout, 'commit', '--allow-empty', '-qm', 'unpublished');
  const start = async (run?: number) => {
    // Admit the session between Update finishing and activation, preserving the existing build/run exclusion.
    if (run) original.panel.jobs.once('end', job => { if (job.kind === 'update') setRun(run); });
    const response = await request('/api/update', {});
    assert.equal(response.status, 202);
    const { id } = await response.json();
    const end = await original.panel.jobs.wait(original.panel.jobs.get(id)!);
    assert.equal(end.state, 'done');
    assert.equal((end.result as { state: string }).state, 'pending-activation');
    return f.calls.filter(call => call.args[0] === 'fetch').length;
  };
  return { ...f, url, original, builds, posts, stopped, request, replace, start, setRun, oldRestarts: () => oldRestarts,
    replacementRestarts: () => replacementRestarts, replacement: () => replacement };
}

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 };
const notice = `document.querySelector('[data-toast-id="update-activation"]')`;
const click = (text: string) => `Array.from(${notice}.querySelectorAll('button')).find(b => b.textContent === ${JSON.stringify(text)}).click()`;
// The status-bar label that replaced the old Restarting notice and dialog.
const label = `document.querySelector('[data-status-reloading]')`;
const labelShown = `${label} && !${label}.hidden && ${label}.textContent.includes('Restarting')`;
// Pages keep their document when the new panel serves the same files; these tests cover the reload, so the page
// has been loaded from "older files".
const olderFiles = `document.xrbUiRevision = 'older-files'; void 0`;
const reconnecting = `document.querySelector('[data-toast-id="panel-reconnecting"]')`;
const errorModal = `document.querySelector('[data-ds-error-dialog][open] [data-error-title]')?.textContent === 'Something went wrong'`;

/** Counts the page's reads of the panel that a change notice can start. */
function countReads(panel: ReturnType<typeof createServer>) {
  const reads = { projects: 0, packages: 0, plugins: 0, navigation: 0, debug: 0, runSettings: 0 };
  interceptReads(panel, route => {
    const at = route?.split('?')[0] ?? '';
    if (at === '/api/projects') reads.projects++;
    if (at === '/api/packages') reads.packages++;
    if (at === '/api/plugins') reads.plugins++;
    if (at === '/api/navigation') reads.navigation++;
    if (at === '/api/debug') reads.debug++;
    if (at.includes('/portable-run')) reads.runSettings++;
    return false;
  });
  return reads;
}

function interceptReads(panel: ReturnType<typeof createServer>, intercept: (route: string | undefined, response: ServerResponse, forward: () => void) => boolean) {
  const server = panel.server;
  const handle = server.listeners('request')[0] as (req: IncomingMessage, res: ServerResponse) => void;
  server.removeListener('request', handle);
  server.prependListener('request', (req, res) => {
    const forward = () => handle.call(server, req, res);
    if (req.method !== 'GET' || !intercept(req.url, res, forward)) forward();
  });
}

// Observe the browser's real fetch rejection without replacing the failing request with a mock exception.
const observeRefreshFailures = `(() => {
  const fetchPanel = window.fetch;
  window.failedRefreshes = [];
  window.fetch = async (...args) => {
    try { return await fetchPanel(...args); }
    catch (error) {
      if (new URL(args[0], location.href).pathname === '/api/projects') window.failedRefreshes.push(error.name);
      throw error;
    }
  };
})()`;
const appsReady = `document.querySelector('#dashboard')?.matches(':not([data-loading])') && !!document.xrbStatusBar`;

// The Windows prerequisite gate lost the browser connection while Git still had work in the fixture checkout.
test('panel shutdown drains Update status Git after the client disconnects', { timeout: 30000 }, async t => {
  const { original, runner, core, url } = await activationFixture(t);
  const started = Promise.withResolvers<void>(), disconnected = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  let statusCode: number | undefined;
  original.panel.updateDeps.git = async (args, cwd, opts) => {
    if (args[0] !== 'status' || cwd !== core.checkout) return runner(args, cwd, opts);
    started.resolve();
    await release.promise;
    const result = await runner(args, cwd, opts);
    statusCode = result.code;
    return result;
  };
  original.server.on('request', (req, res) => {
    if (req.url === '/api/update') res.once('close', () => disconnected.resolve());
  });
  const closeRemoteUpdates = original.panel.remoteUpdates.close.bind(original.panel.remoteUpdates);
  original.panel.remoteUpdates.close = async () => { await closeRemoteUpdates(); release.resolve(); };
  const abort = new AbortController();
  const request = fetch(new URL('/api/update', url), { signal: AbortSignal.any([t.signal, abort.signal]) }).then(() => null, (error: Error) => error);
  try {
    assert.equal(await Promise.race([started.promise.then(() => 'status'), request.then(() => 'response')]), 'status');
    abort.abort();
    assert.equal((await request)?.name, 'AbortError');
    await disconnected.promise;
    await original.close();
    assert.equal(statusCode, 0, 'the real Git status command finished before shutdown released the checkout');
  } finally { abort.abort(); release.resolve(); }
});

test('Update restart tolerates a dropped in-flight Apps inventory refresh and reloads', options, async t => {
  const f = await activationFixture(t);
  let restarting = false;
  f.original.panel.onRestart = () => { restarting = true; };
  let checkpoint = 'the initial Apps page';
  const logInterrupted = () => console.error(`[Update restart fixture] interrupted while waiting for ${checkpoint}`);
  t.signal.addEventListener('abort', logInterrupted, { once: true });
  try {
    await withBrowser(async ({ navigate, evaluate, on, send }) => {
      await navigate(f.url, appsReady);
      await until(() => f.original.hub.size > 0, 'Apps event stream connected');
      await evaluate(observeRefreshFailures);
      await evaluate('window.__updateOldDocument = true');
      await evaluate(olderFiles);
      const inventory = new URL('/api/projects', f.url).href;
      let paused: { requestId: string; request: { url: string; method: string } } | undefined;
      const unsubscribe = on<NonNullable<typeof paused>>('Fetch.requestPaused', event => { paused ??= event; });
      try {
        // Chrome may retry an idempotent GET after a socket reset, so fail the request at Chrome's network boundary.
        await send('Fetch.enable', { patterns: [{ urlPattern: inventory, requestStage: 'Request' }] });
        checkpoint = 'the inventory refresh';
        // From the Update on, a change leaves the apps as they are until the restart; one just before it reads them, and that
        // read is still under way when the panel restarts.
        f.original.hub.send('projects-changed', {});
        await until(() => paused, 'a project change triggered a real GET /api/projects refresh');
        assert.ok(paused);
        assert.equal(paused.request.method, 'GET');
        assert.equal(paused.request.url, inventory);
        checkpoint = 'Update';
        await f.start();
        checkpoint = 'the status-bar restart announcement';
        await until(async () => restarting && await evaluate(labelShown), 'Update restart was announced by the label');
        checkpoint = 'the original panel to close';
        await f.original.close();
        checkpoint = 'Chrome to fail the paused inventory refresh';
        await send('Fetch.failRequest', { requestId: paused.requestId, errorReason: 'Failed' });
      } finally {
        unsubscribe();
        await send('Fetch.disable');
      }
      checkpoint = 'the browser to report its dropped refresh';
      await until(() => evaluate(`window.failedRefreshes.includes('TypeError')`), 'the in-flight refresh saw a browser network error');
      assert.equal(await evaluate(errorModal), false, 'no generic modal over the Update restart notice');
      assert.equal(await evaluate(`!!${reconnecting}`), false, 'the restart already owns connectivity feedback');
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false, 'no dialog while the panel restarts');
      checkpoint = 'the replacement Apps page';
      await f.replace();
      await until(() => evaluate(`!window.__updateOldDocument && (${appsReady})`), 'Apps reloaded on the replacement');
      assert.equal(await evaluate(errorModal), false);
      checkpoint = 'Chrome to close';
    });
  } finally {
    t.signal.removeEventListener('abort', logInterrupted);
  }
});

async function writeWorkspaceFile(workspace: string, relative: string, content: string | object) {
  const file = path.join(workspace, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
}

// The reported Update gap is visible in Apps before its Publish tab and Headset option return.
for (const freshDocument of [false, true]) test(`Update keeps Restarting through Apps readiness (${freshDocument ? 'fresh document' : 'same document'})`, options, async t => {
  const workspaceBuild = Promise.withResolvers<void>(), hostRead = Promise.withResolvers<void>(), extensionRead = Promise.withResolvers<void>();
  let hostRequested = false, extensionRequested = false;
  const f = await activationFixture(t, {
    finishWorkspace: workspaceBuild.promise,
    async prepareReplacement(server, workspace) {
      const plugin = 'plugins/headset';
      await writeWorkspaceFile(workspace, `${plugin}/xrb-plugin.json`, { title: 'Headset', type: 'platform', version: '0.1.0',
        ...(freshDocument ? { exports: { 'panel-extension': './extension.mjs' } } : {}) });
      await writeWorkspaceFile(workspace, `${plugin}/package.json`, { xrBuild: { packager: './services.mjs', publisher: './services.mjs' } });
      await writeWorkspaceFile(workspace, `${plugin}/services.mjs`, `
        export const packager={name:'headset',label:'Headset',target:'webxr',identityFields:[],validate:()=>[],build(){throw Error('This fixture does not build packages.')}};
        const noPublication=()=>{throw Error('This fixture does not publish.');};
        export const publisher={name:'webxr',label:'WebXR',origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:noPublication,unpublish:noPublication};
      `);
      if (freshDocument) {
        await writeWorkspaceFile(workspace, `${plugin}/extension.mjs`, `export function createPanelExtension(){return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}}}}`);
        await writeWorkspaceFile(workspace, `${plugin}/browser.mjs`, `export const version=1;export function mount(host){host.consoleTabs.register({id:'devices',label:'Devices'});}`);
      }
      await server.panel.loadInitialServices();
      interceptReads(server, (route, response, forward) => {
        if (route === '/api/host') hostRequested = true;
        else if (route === '/api/panel-extensions') extensionRequested = true;
        else return false;
        const gate = route === '/api/host' ? hostRead : extensionRead;
        void gate.promise.then(() => { if (!response.destroyed) forward(); });
        return true;
      });
    },
  });
  try {
    await writeWorkspaceFile(f.workspace.checkout, 'projects/apps/viewer/app.json', { name: 'Viewer', kind: 'app', entry: 'dist', target: 'webxr' });
    await writeWorkspaceFile(f.workspace.checkout, 'projects/apps/viewer/dist/index.html', '<title>Viewer</title>');
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        addEventListener('pagereveal', event => event.viewTransition?.skipTransition(), { once: true });
        localStorage.setItem('panel.selected', 'viewer');
      ` });
      const proof = process.env.XRB_PROOF_DIR;
      if (proof) {
        await fs.mkdir(proof, { recursive: true });
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      }
      const snap = async (phase: string) => {
        if (!proof) return;
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(proof, `${freshDocument ? 'reload' : 'resume'}-${phase}.png`), Buffer.from(data, 'base64'));
      };
      const publish = `document.querySelector('[data-surface="publish"]')`;
      const headset = `document.querySelector('.platform-options [data-choice="webxr:headset"]')`;
      const devices = `document.querySelector('[data-console-item="plugin-workspace-headset-devices"]')`;
      const restartingShown = `Boolean(${labelShown} && ${label}.getClientRects().length && getComputedStyle(${label}).visibility === 'visible')`;
      await navigate(f.url, `document.body.hasAttribute('data-panel-loaded') && !!document.xrbUiRevision && !!document.querySelector('[data-surface="build"]')`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      const outgoing = `window.__beforeUpdate === true`;
      await evaluate(`window.__beforeUpdate = true; ${freshDocument ? olderFiles : 'void 0'}`);
      assert.deepEqual(await evaluate(`[!!${publish}, !!${headset}, !!${devices}]`), [false, false, false]);
      await until(() => f.original.hub.size > 0, 'Apps connected before Update');
      await f.start();
      await until(() => !!f.replacement()?.server.listening, 'replacement is serving requests');
      try {
        await until(() => evaluate(restartingShown), 'Restarting while workspace plugin work is held');
        assert.equal(await evaluate(outgoing), true, 'the incoming server has not replaced the page during plugin work');
        await snap('workspace-plugins');
      } finally { workspaceBuild.resolve(); }

      await until(() => hostRequested && extensionRequested, 'the replacement Apps view requested its host and console extensions');
      assert.equal(await evaluate(outgoing), !freshDocument, 'the intended browser handoff path ran');
      await until(() => evaluate(`!!document.querySelector('#projects [data-id="viewer"]')
        && getComputedStyle(document.querySelector('#dashboard')).visibility === 'visible'
        && !document.querySelector('#dashboard').inert`), 'the normal Apps controls are visible while the host read is held');
      assert.equal(await evaluate(restartingShown), true, 'Restarting stays visible while the replacement view reads plugins');
      assert.equal(await evaluate(`document.querySelector('[data-page-loading]')?.getClientRects().length`), 0, 'no second loading message');
      await snap('loading-contributions');
      hostRead.resolve();

      await until(() => evaluate(`!!${publish} && !!${headset} && document.body.hasAttribute('data-panel-loaded')`), 'Publish and Headset rendered');
      assert.equal(await evaluate(`${restartingShown} && !${devices}`), true, 'Restarting stays until the console contributions finish too');
      extensionRead.resolve();
      await until(() => evaluate(`${freshDocument ? `!!${devices} && ` : ''}${label}?.hidden`), 'the status clears after the contribution read');
      assert.deepEqual(await evaluate(`[${publish}.textContent.trim(), ${headset}.textContent.trim(), ${devices}?.textContent.trim() ?? null]`),
        ['Publish', 'Headset', freshDocument ? 'Devices' : null]);
      await snap('ready');
    });
  } finally { workspaceBuild.resolve(); hostRead.resolve(); extensionRead.resolve(); }
});

// A workspace platform plugin as a person has it before an Update: the Station platform with its package fields, a
// publisher, and a panel extension that adds a Recordings console tab and a Camera button to the run control.
async function writeStationPlugin(workspace: string) {
  const plugin = 'plugins/station';
  await writeWorkspaceFile(workspace, `${plugin}/xrb-plugin.json`, { title: 'Station', type: 'platform', version: '0.1.0', exports: { 'panel-extension': './extension.mjs' } });
  await writeWorkspaceFile(workspace, `${plugin}/package.json`, { xrBuild: { packager: './services.mjs', publisher: './services.mjs' } });
  await writeWorkspaceFile(workspace, `${plugin}/services.mjs`, `
    const field=(key,label,kind,extra={})=>({key,label,kind,required:true,...extra});
    export const packager={name:'station',label:'Station',identityFields:[field('id','Package ID','text',{hidden:true}),field('title','Title','text'),field('version','Version','version')],
      validate:()=>[],build(){throw Error('This fixture does not build packages.')}};
    const noPublication=()=>{throw Error('This fixture does not publish.');};
    export const publisher={name:'fixture',label:'Fixture',origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:noPublication,unpublish:noPublication};
  `);
  await writeWorkspaceFile(workspace, `${plugin}/extension.mjs`, `export function createPanelExtension(){return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}}}}`);
  await writeWorkspaceFile(workspace, `${plugin}/browser.mjs`, `export const version=1;export function mount(host){
    host.consoleTabs.register({id:'recordings',label:'Recordings'});
    host.runControls.register(({element})=>{const b=element.ownerDocument.createElement('button');b.type='button';b.textContent='Camera';element.append(b);return ()=>b.remove();});
  }`);
}

// The Build tab of an app on Station as the person reads it, and where its card sits. A control that cannot work yet may be
// disabled; a platform tab that turns unavailable, or anything that goes or moves, is a change.
const STATION_SHOWN = `(() => {
  const box = element => { const at = element.getBoundingClientRect(); return [Math.round(at.top), Math.round(at.height)]; };
  return {
    tabs: [...document.querySelectorAll('.project-workflow-tabs [role=tab]')].map(tab => tab.textContent.trim()),
    platforms: [...document.querySelectorAll('.platform-options [data-choice]')].map(b => b.textContent.trim()
      + (b.getAttribute('aria-pressed') === 'true' ? ' (chosen)' : '') + (b.disabled || b.getAttribute('aria-disabled') === 'true' ? ' (unavailable)' : '')),
    embedded: !!document.querySelector('#act-embed'),
    title: document.querySelector('[name="plugins.station.title"]')?.value ?? null,
    version: document.querySelector('#act-version')?.value ?? null,
    build: document.querySelector('#act-package')?.textContent.trim() ?? null,
    runControls: [...document.querySelectorAll('.ds-run-extension')].filter(slot => !slot.hidden).map(slot => slot.textContent.trim()),
    consoleTabs: [...document.querySelectorAll('[data-console-item]')].map(tab => tab.querySelector('span')?.textContent.trim()),
    cards: [...document.querySelectorAll('#detail > *')].filter(card => card.getClientRects().length).map(box),
  };
})()`;
type Shown = Record<string, unknown>;
const withoutCards = ({ cards: _cards, ...shown }: Shown) => shown;
const STATION_BUILD = { tabs: ['Run', 'Publish', 'Build'], platforms: ['Desktop', 'Station (chosen)'], embedded: true, title: 'Viewer Demo', version: '0.1.8', build: 'Build',
  runControls: ['Camera', 'Camera'], consoleTabs: ['Jobs', 'Logs', 'Debug', 'Recordings'] };

// A workspace whose packages need a Rebuild has the panel try to install them in the background; here that attempt fails at
// once, as it does offline, and the Rebuild stays pending.
const installNoPackages = async () => { throw new Error('This fixture installs no packages.'); };

/**
 * An Update restart of a workspace whose Station plugin is on screen. The workspace has a Rebuild pending (its packages are
 * not installed), as it often has after an Update. The new panel reloads its plugin services while the page reads it, and its
 * console extension read is held: what the page draws meanwhile comes from what it knew. `removed`: the Update took the
 * plugin away. Resolves what the page showed before, what it showed in each of a few looks during the restart, and after.
 */
async function stationRestart(t: TestContext, { freshDocument, removed = false, drawer = false, after }: { freshDocument: boolean; removed?: boolean; drawer?: boolean; after: object }) {
  const workspaceBuild = Promise.withResolvers<void>(), reload = Promise.withResolvers<void>(), extensionRead = Promise.withResolvers<void>();
  const answered = new Set<string>();
  let extensionRequested = false;
  const f = await activationFixture(t, {
    finishWorkspace: workspaceBuild.promise,
    async prepareReplacement(server, workspace) {
      server.panel.rebuildDeps.installWorkspace = installNoPackages;
      if (removed) await fs.rm(path.join(workspace, 'plugins/station'), { recursive: true });
      await server.panel.loadInitialServices();
      if (!removed) {
        // The reload empties the service lists and says so (servicesAbsent) until its discovery, held here, answers.
        const discover = server.panel.discoverPluginServices;
        server.panel.discoverPluginServices = ((...args: Parameters<typeof discover>) => args.length > 2 ? discover(...args) : reload.promise.then(() => discover(...args))) as typeof discover;
        void server.panel.plugins.refreshPluginServices().catch(() => {});
      }
      interceptReads(server, (route, response, forward) => {
        const at = route?.split('?')[0] ?? '';
        if (at === '/api/plugins' || at === '/api/projects') response.once('finish', () => answered.add(at));
        if (at !== '/api/panel-extensions') return false;
        extensionRequested = true;
        void extensionRead.promise.then(() => { if (!response.destroyed) forward(); });
        return true;
      });
    },
  });
  try {
    f.original.panel.rebuildDeps.installWorkspace = installNoPackages;
    await writeStationPlugin(f.workspace.checkout);
    await writeWorkspaceFile(f.workspace.checkout, 'package.json', { name: 'fixture-workspace', private: true, dependencies: { 'left-pad': '1.3.0' } });
    await writeWorkspaceFile(f.workspace.checkout, 'projects/apps/viewer/app.json', { name: 'Viewer', kind: 'app', entry: 'dist', platform: 'station',
      plugins: { station: { id: 'com.example.viewer', title: 'Viewer Demo', version: '0.1.8' } } });
    await writeWorkspaceFile(f.workspace.checkout, 'projects/apps/viewer/dist/index.html', '<title>Viewer</title>');
    await f.original.panel.loadInitialServices();
    let seen: { before: Shown; during: Shown[]; after: Shown; drawerBefore: string | null; drawerDuring: (string | null)[]; underline: { selected: string; under: string | null } } | undefined;
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        addEventListener('pagereveal', event => event.viewTransition?.skipTransition(), { once: true });
        localStorage.setItem('panel.selected', 'viewer');
      ` });
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const proof = process.env.XRB_PROOF_DIR;
      const snap = async (phase: string) => {
        if (!proof) return;
        await fs.mkdir(proof, { recursive: true });
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(proof, `${removed ? 'removed' : freshDocument ? 'reload' : 'resume'}-${phase}.png`), Buffer.from(data, 'base64'));
      };
      const shown = () => evaluate(STATION_SHOWN);
      // The card has settled when two looks a moment apart agree (a tab change slides its underline and resizes the card).
      const settled = async () => {
        let last = await shown();
        for (let look = 0; look < 40; look++) { await sleep(250); const next = await shown(); if (JSON.stringify(next) === JSON.stringify(last)) return next; last = next; }
        return last;
      };
      await navigate(f.url, `document.body.hasAttribute('data-panel-loaded') && !!document.querySelector('[data-surface="build"]')`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(() => evaluate(`!!document.querySelector('#act-package') && document.querySelectorAll('.ds-run-extension button').length === 2
        && !!document.querySelector('[data-console-item$="recordings"]') && !!document.querySelector('[data-status-item]:not([hidden])')`), 'the Build tab with a Rebuild pending');
      if (drawer) await evaluate(`document.querySelector('[data-console-item$="recordings"]').click()`);
      const drawerTitle = () => evaluate(`(() => { const d = document.querySelector('#ds-console'); return d && !d.hidden ? d.querySelector('.ds-console-title')?.textContent ?? null : null; })()`) as Promise<string | null>;
      const drawerBefore = await drawerTitle();
      const before = await settled();
      await snap('before');
      await evaluate(`window.__beforeUpdate = true; ${freshDocument ? olderFiles : 'void 0'}`);
      await until(() => f.original.hub.size > 0, 'Apps connected before Update');
      await f.start();
      await until(() => !!f.replacement()?.server.listening, 'replacement is serving requests');
      await until(() => evaluate(labelShown), 'Restarting');
      workspaceBuild.resolve();
      await until(() => extensionRequested && answered.has('/api/plugins') && answered.has('/api/projects'), 'the page read the plugins, apps and console extensions of the new panel');
      assert.equal(await evaluate(`window.__beforeUpdate === true`), !freshDocument, 'the intended browser handoff path ran');
      await until(() => evaluate(`!!document.querySelector('#projects [data-id="viewer"]') && getComputedStyle(document.querySelector('#dashboard')).visibility === 'visible'
        && !document.querySelector('#dashboard').inert && document.body.hasAttribute('data-panel-loaded')`), 'the Apps page shows its content under Restarting');
      const during: Shown[] = [], drawerDuring: (string | null)[] = [];
      for (let look = 0; look < 5; look++) { during.push(await shown()); drawerDuring.push(await drawerTitle()); await sleep(200); }
      assert.equal(await evaluate(labelShown), true, 'Restarting shows through these looks');
      await snap('during');
      reload.resolve(); extensionRead.resolve();
      await until(() => evaluate(`${label}?.hidden`), 'the restart is over');
      // What a restart took away goes once it is over, when the page reads the new panel again.
      const wanted = JSON.stringify(after);
      for (let look = 0; look < 80 && JSON.stringify(withoutCards(await shown())) !== wanted; look++) await sleep(100);
      const final = await settled();
      await snap('after');
      // The tab the underline sits under: the strip's tab whose box holds the indicator's centre.
      const underline = await evaluate(`(() => { const strip = document.querySelector('.project-workflow-tabs'), tabs = [...strip.querySelectorAll('[role=tab]')].filter(tab => !tab.hidden);
        const mark = strip.querySelector('.ds-tab-indicator')?.getBoundingClientRect(), centre = mark ? mark.left + mark.width / 2 : null;
        const under = tabs.find(tab => { const box = tab.getBoundingClientRect(); return centre !== null && centre >= box.left && centre <= box.right; });
        return { selected: strip.querySelector('[role=tab][aria-selected=true]')?.textContent.trim(), under: under?.textContent.trim() ?? null }; })()`) as { selected: string; under: string | null };
      seen = { before, during, after: final, drawerBefore, drawerDuring, underline };
    });
    return seen!;
  } finally { workspaceBuild.resolve(); reload.resolve(); extensionRead.resolve(); }
}

// The owner asked that while XR Build restarts, the page stays as it was: every tab, platform, field, button and status bar
// item with its last known value, and nothing moves. Kept from the page before, also when the restart reloads the page.
for (const freshDocument of [false, true]) test(`an Update restart keeps every plugin tab, platform, field and control in place (${freshDocument ? 'fresh document' : 'same document'})`, options, async t => {
  const { before, during, after } = await stationRestart(t, { freshDocument, after: STATION_BUILD });
  assert.deepEqual(withoutCards(before), STATION_BUILD, 'the Build tab before the Update');
  for (const look of during) assert.deepEqual(look, before, 'the Build tab while the panel restarts');
  assert.deepEqual(after, before, 'the Build tab after the restart');
});

// The owner asked that the page stay as it was while XR Build restarts. A console drawer open on a plugin's tab, Recordings, keeps
// that tab when the restart reloads the page, instead of falling back to Logs until the plugin loads.
test('a reloaded page keeps the console drawer on a plugin tab while XR Build restarts', options, async t => {
  const { drawerBefore, drawerDuring } = await stationRestart(t, { freshDocument: true, drawer: true, after: STATION_BUILD });
  assert.equal(drawerBefore, 'Recordings', 'the drawer shows Recordings before the Update');
  assert.deepEqual(drawerDuring, Array(5).fill('Recordings'), 'the drawer keeps Recordings in every look during the restart');
});

// The owner asked that a plugin the Update removed or turned off goes once the new panel has loaded: what the page remembered
// from before does not keep it. The app stays on its own platform, which shows unavailable.
test('a plugin an Update removed goes once the new panel has loaded', options, async t => {
  const gone = { tabs: ['Run', 'Publish', 'Build'], platforms: ['Desktop', 'Station (chosen) (unavailable)'], embedded: false, title: null, version: null, build: null,
    runControls: [], consoleTabs: ['Jobs', 'Logs', 'Debug'] };
  const { before, after, underline } = await stationRestart(t, { freshDocument: true, removed: true, after: gone });
  assert.deepEqual(withoutCards(before), STATION_BUILD, 'the Build tab before the Update');
  assert.deepEqual(withoutCards(after), gone, 'the Build tab once the new panel has loaded');
  assert.deepEqual(underline, { selected: 'Build', under: 'Build' }, 'the selected-tab underline sits under the selected tab');
});

const DEMO_APP = { name: 'Demo', kind: 'app', entry: '.', appSettings: [{ id: 'caption', label: 'Caption', type: 'text', default: 'Example' }] };
async function writeDemoApp(workspace: string, manifest: object = DEMO_APP) {
  await writeWorkspaceFile(workspace, 'projects/unsorted/demo/app.json', manifest);
  await writeWorkspaceFile(workspace, 'projects/unsorted/demo/index.html', '<html><body>fixture</body></html>');
}
const demoCaption = `document.querySelector('[name="appSettings.caption"]')`;
const startControl = `document.querySelector('#run-dock button:not([data-run-pause])')`;
const debugSection = `!!document.querySelector('[data-settings-key="debug"]')`;
const demoIcon = `(() => { const img = [...document.querySelectorAll('.proj')].find(row => row.textContent.includes('Demo'))?.querySelector('img');
  return !!img?.complete && img.naturalWidth > 0 && !img.classList.contains('icon-loading'); })()`;
// The Output and Input dropdowns as drawn: the label of their value, the word beside it, and whether they can open.
const runLists = `(() => { const shown = id => { const button = document.querySelector('[data-run-param="' + id + '"]')?.closest('.dropdown')?.querySelector('.dropdown-btn');
  return button ? { label: button.querySelector('.ds-option-label')?.textContent ?? null, detail: button.querySelector('.ds-option-detail')?.textContent ?? null, disabled: button.disabled } : null; };
  return { output: shown('display'), input: shown('inputs') }; })()`;
// The same screen from every panel, wherever the tests run.
const FIXTURE_MONITORS = JSON.stringify({ monitors: [{ index: 0, name: 'Fixture screen', primary: true, handle: null, slots: [] }] });
function answerMonitors(response: ServerResponse) { response.writeHead(200, { 'content-type': 'application/json' }); response.end(FIXTURE_MONITORS); }

// The owner asked that after an Update the new page shows at once, drawn from the values the page before it knew, while the
// new panel's first reads run: only the affected controls show Refreshing (Start, and Output and Input inside their
// dropdowns), and Start never shows ready on those values. The rest stays as it was, the Debug settings and the app's icon
// included, so nothing moves when the reads answer.
test('after an Update the new page shows the app it knew while the new panel reads, with Start refreshing', options, async t => {
  const reads = Promise.withResolvers<void>();
  let projectsAsked = false;
  const f = await activationFixture(t, {
    debug: true,
    async prepareReplacement(server) {
      interceptReads(server, (route, response, forward) => {
        const at = route?.split('?')[0] ?? '';
        if (at !== '/api/projects' && at !== '/api/debug' && at !== '/api/monitors' && at !== '/api/plugins' && !at.endsWith('/icon')) return false;
        if (at === '/api/projects') projectsAsked = true;
        void reads.promise.then(() => { if (response.destroyed) return; if (at === '/api/monitors') answerMonitors(response); else forward(); });
        return true;
      });
    },
  });
  interceptReads(f.original, (route, response) => { if (route !== '/api/monitors') return false; answerMonitors(response); return true; });
  try {
    await writeDemoApp(f.workspace.checkout);
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'demo');` });
      // Pictures of the page before, during and after the restart, for a change's proof (as the Station restart tests take them).
      const proof = process.env.XRB_PROOF_DIR;
      if (proof) await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const snap = async (phase: string) => {
        if (!proof) return;
        await fs.mkdir(proof, { recursive: true });
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(proof, `update-page-${phase}.png`), Buffer.from(data, 'base64'));
      };
      const ready = `${demoCaption}?.value === 'Example' && !${startControl}.disabled && ${startControl}.dataset.tooltip === 'Start'`;
      await navigate(f.url, `document.body.hasAttribute('data-panel-loaded') && ${ready} && ${debugSection} && ${demoIcon}`);
      const lists = await evaluate(runLists) as { output: { label: string }; input: { label: string } };
      assert.deepEqual(lists, { output: { label: 'Fixture screen', detail: null, disabled: false }, input: { label: lists.input.label, detail: null, disabled: false } },
        'Output and Input are ready before the Update');
      await snap('before');
      await evaluate(`window.__beforeUpdate = true; ${olderFiles}`);
      await until(() => f.original.hub.size > 0, 'Apps connected before Update');
      await f.start();
      await until(() => projectsAsked, 'the new page asked the new panel for its apps');
      await until(() => evaluate(`!window.__beforeUpdate && !document.body.hasAttribute('data-page-shell-pending') && ${demoCaption}?.value === 'Example' && ${demoIcon}`),
        'the new page shows the app, its icon and its settings while the reads run');
      await snap('during');
      assert.deepEqual(await evaluate(`({ restarting: ${labelShown}, disabled: ${startControl}.disabled, tooltip: ${startControl}.dataset.tooltip, debug: ${debugSection} })`),
        { restarting: true, disabled: true, tooltip: 'Refreshing', debug: true }, 'Start waits for the new panel under Restarting; Debug stays');
      assert.deepEqual(await evaluate(runLists), { output: { label: 'Refreshing', detail: null, disabled: true }, input: { label: 'Refreshing', detail: null, disabled: true } },
        'Output and Input read Refreshing and wait for the new panel');
      reads.resolve();
      await until(() => evaluate(`${label}?.hidden && ${ready} && ${debugSection}`), 'Start is ready once the restart is over');
      await until(async () => JSON.stringify(await evaluate(runLists)) === JSON.stringify(lists), 'Output and Input are ready once the new panel answered them');
      await snap('after');
    });
  } finally { reads.resolve(); }
});

// The owner's picture showed an app as broken while XR Build restarted after an Update: the panel still answering ran the code
// from before the Update and read the updated manifest with it. Until the restart the page keeps the apps and plugins it knew.
test('after an Update the page keeps the apps and plugins it knew until the restart instead of the old panel reading the updated files', options, async t => {
  const f = await activationFixture(t);
  f.original.panel.onRestart = () => {};
  const reads = countReads(f.original);
  await writeDemoApp(f.workspace.checkout);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'demo');` });
    await navigate(f.url, `${appsReady} && ${demoCaption}?.value === 'Example'`);
    await until(() => f.original.hub.size > 0, 'Apps connected before Update');
    await f.start();
    // What the Update brought that the running code cannot read: a setting of a kind it does not know.
    await writeDemoApp(f.workspace.checkout, { ...DEMO_APP, appSettings: [{ id: 'caption', label: 'Caption', type: 'newer-kind' }] });
    const before = { ...reads };
    f.original.hub.send('projects-changed', {});
    // The same change reads the packages right after the apps (live-events.js): once they are read, an apps read would have been too.
    await until(() => reads.packages > before.packages, 'the page acted on the change');
    assert.equal(reads.projects, before.projects, 'the page did not read the apps from the panel that runs the code from before the Update');
    assert.deepEqual(await evaluate(`({ caption: ${demoCaption}?.value ?? null, errors: document.querySelector('#detail .errors')?.textContent ?? null })`),
      { caption: 'Example', errors: null });
    const beforePlugins = { ...reads };
    f.original.hub.send('plugins-changed', {});
    // The packages notice after it reads the packages (live-events.js): once they are read, the plugin change was handled.
    f.original.hub.send('packages-changed', {});
    await until(() => reads.packages > beforePlugins.packages, 'the page acted on the notices');
    assert.deepEqual({ ...reads, packages: beforePlugins.packages }, beforePlugins,
      'a plugin change read no plugins, run settings, Debug presets or navigation from the panel that runs the code from before the Update');
  });
});

// The owner asked that the page not stay on what it last read when an Update's restart waits for a running app or fails: the
// panel that answers then keeps answering, so the apps, the plugins and what a plugin change reads come from it again.
for (const ending of ['waits for a running app', 'fails'] as const) test(`after an Update whose restart ${ending}, the page reads the apps and plugins again`, options, async t => {
  const f = await activationFixture(t);
  let attempts = 0;
  // A restart that did not stop the panel: past the page's wait, it offers Restart (see the timed-out Update test).
  if (ending === 'fails') f.original.panel.onRestart = () => { attempts++; (f.original.panel as unknown as { restartRequestedMs: number }).restartRequestedMs -= 31_000; };
  const reads = countReads(f.original);
  await writeDemoApp(f.workspace.checkout);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'demo');` });
    await navigate(f.url, `${appsReady} && ${demoCaption}?.value === 'Example'`);
    await evaluate(`(() => { const now = Date.now; Date.now = () => now() + (window.__restartClockOffset ?? 0); })()`);
    await until(() => f.original.hub.size > 0, 'Apps connected before Update');
    let held = { ...reads };
    if (ending === 'fails') {
      await f.start();
      await until(async () => attempts === 1 && await evaluate(labelShown), 'the restart is under way');
      // Told while the restart is coming, the page holds these reads until the restart is over or has failed.
      held = { ...reads };
      f.original.hub.send('projects-changed', {});
      f.original.hub.send('plugins-changed', {});
      await evaluate('window.__restartClockOffset = 31_000');
      await until(() => evaluate(`${notice}?.textContent.includes('Choose Restart to try again.')`), 'the restart failed');
    } else {
      await f.start(77);
      await until(() => evaluate(`${notice}?.textContent.includes('Update installed')`), 'the restart waits for the app');
      held = { ...reads };
      f.original.hub.send('projects-changed', {});
      f.original.hub.send('plugins-changed', {});
    }
    await until(() => reads.projects > held.projects && reads.plugins > held.plugins && reads.navigation > held.navigation && reads.runSettings > held.runSettings,
      'the page read the apps, the plugins and what the plugin change asked for from the panel that still answers');
  });
});

// Found by an intermittent CI failure: a status bar read begun before the disconnect answered after it and closed the notice.
test('an unexpected Apps refresh disconnect shows reconnecting feedback until the panel answers', options, async t => {
  const f = await activationFixture(t);
  let mode = '', holdStatus = false;
  const pings: { response: ServerResponse; forward: () => void }[] = [], statusReads: (() => void)[] = [];
  interceptReads(f.original, (route, response, forward) => {
    if (route === '/api/update/available' && holdStatus) { statusReads.push(forward); return true; }
    if (route === '/api/ping' && mode === 'offline') { pings.push({ response, forward }); return true; }
    if (route !== '/api/projects' || !mode) return false;
    if (mode === 'offline') response.destroy();
    else { response.writeHead(500, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: 'Fixture inventory error' })); }
    return true;
  });
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(f.url, appsReady);
      await until(() => f.original.hub.size > 0, 'Apps event stream connected');
      await evaluate(observeRefreshFailures);
      // A status read the panel answers before the disconnect, held so its reply lands after the notice shows.
      holdStatus = true;
      await evaluate('window.statusRead = document.xrbStatusBar.refresh(); void 0');
      await until(() => statusReads.length, 'a status read began before the disconnect');
      mode = 'offline';
      f.original.hub.send('projects-changed', {});
      await until(() => evaluate(`window.failedRefreshes.includes('TypeError') && !!${reconnecting}`), 'network loss has friendly feedback');
      holdStatus = false;
      for (const forward of statusReads) forward();
      assert.equal(await evaluate(`window.statusRead.then(() => !!${reconnecting})`), true, 'a reply to a read begun before the loss keeps the notice');
      assert.match(await evaluate(`${reconnecting}.textContent`), /Panel is not reachable.*Reconnecting/);
      assert.equal(await evaluate(errorModal), false);
      mode = '';
      for (const ping of pings) if (!ping.response.destroyed) ping.forward();
      await until(() => evaluate(`!${reconnecting}`), 'the notice cleared on a healthy ping');
      mode = 'error';
      f.original.hub.send('projects-changed', {});
      await until(() => evaluate(errorModal), 'a real HTTP failure still shows the error dialog');
      assert.match(await evaluate(`document.querySelector('[data-ds-error-dialog][open] [data-error-details]').textContent`), /Fixture inventory error/);
      assert.equal(await evaluate(`document.querySelector('[data-error-retry]').hidden`), true, 'generic errors do not replay actions');
    });
  } finally { for (const { response } of pings) response.destroy(); }
});

for (const mode of ['idle', 'later', 'confirmed', 'replaced'] as const) test(`Update activation is panel-owned: ${mode}`, options, async t => {
  const f = await activationFixture(t), origin = f.original.panel.instanceId;
  await withBrowser(async ({ navigate, evaluate }) => {
    const page = `${f.url}/design`;
    await navigate(page, '!!document.xrbStatusBar');
    await evaluate(`window.__updateOldDocument = true;
      ${olderFiles};
      new MutationObserver(() => { if (${labelShown}) sessionStorage.setItem('test-update-restarting', ${label}.textContent); })
        .observe(document.body, { childList: true, subtree: true, attributes: true }); void 0;`);
    const fetches = await f.start(mode === 'idle' ? undefined : 77);
    if (mode !== 'idle') {
      await until(() => evaluate(`${notice}?.textContent.includes('Update installed')`), 'non-blocking notice');
      assert.equal(await evaluate(`${notice}.dataset.tone`), 'info');
      assert.equal(await evaluate("!!document.querySelector('[data-ds-rebuild-dialog][open]')"), false);
      assert.deepEqual(f.stopped, []);
      if (mode === 'later') {
        await evaluate(`${notice}.querySelector('[aria-label=Dismiss]').click()`);
        assert.match(await evaluate(`sessionStorage.getItem('panel.updateActivationLater')`), new RegExp('^'+origin+':'));
        await navigate(page, '!!document.xrbStatusBar');
        assert.equal(await evaluate(`!!${notice}`), false);
        await evaluate(`window.__updateOldDocument = true; ${olderFiles};`);
        assert.equal(f.oldRestarts(), 0);
        const stop = await f.request('/api/run/stop', {}); assert.equal(stop.status, 200);
      } else if (mode === 'confirmed') {
        let unblock!: () => void;
        const blocked = f.original.panel.jobs.start('host-rebuild', null, 'maintenance', () => new Promise<void>(resolve => { unblock = resolve; }));
        try {
          const response = await f.request('/api/restart', { confirm: true, expectedInstanceId: origin, expectedRun: 77 });
          assert.equal(response.status, 409);
          assert.equal((await response.json()).details.code, 'rebuild-running');
          assert.equal(blocked.state, 'running'); assert.deepEqual(f.stopped, []);
        } finally { unblock(); await f.original.panel.jobs.wait(blocked); }
        await evaluate(click('Restart now'));
      } else {
        // A different process takes over while the old panel was waiting. The browser only observes it.
        await f.replace();
      }
    }
    await until(() => !!f.replacement()?.server.listening, 'replacement listening');
    const panel = f.replacement()!.panel;
    const continuation = panel.jobs.list().find(job => job.title === 'Finish workspace plugins after Update');
    assert.ok(continuation); assert.equal((await panel.jobs.wait(panel.jobs.get(continuation.id)!)).state, 'done');
    await until(() => evaluate(`!window.__updateOldDocument && !document.xrbPanelRestarting && !!document.xrbStatusBar`), 'new page reloaded');
    if (mode === 'idle') assert.equal(await evaluate(`sessionStorage.getItem('test-update-restarting')`), 'Restarting');
    assert.deepEqual(f.builds, ['core', 'workspace']);
    assert.equal(f.calls.filter(call => call.args[0] === 'fetch').length, fetches);
    assert.equal(f.oldRestarts(), mode === 'replaced' ? 0 : 1);
    assert.equal(f.replacementRestarts(), 0);
    assert.deepEqual(f.posts, mode === 'confirmed' ? [origin, origin] : []);
    assert.deepEqual(f.stopped, mode === 'idle' ? [] : [77]);
    if (mode === 'replaced') {
      const stale = await f.request('/api/restart', { confirm: true, expectedInstanceId: origin, expectedRun: 77 });
      assert.equal(stale.status, 409); assert.equal(f.replacementRestarts(), 0);
    }
  });
});

// XR2-445: a workspace on a live branch with uncommitted work is no longer an exception. Update restarts like any core
// Update (after the app run, if one is going) and shows no "Workspace stayed on its branch" notice, toast or dialog.
for (const mode of ['idle', 'app run'] as const) test(`Update with uncommitted work on a workspace branch restarts by itself and stays quiet: ${mode}`, options, async t => {
  const f = await activationFixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'feature/local-settings');
  await fs.writeFile(path.join(dir, 'app-draft.json'), '{"draft":true}\n');
  const workspace = () => [git(dir, 'symbolic-ref', 'HEAD'), git(dir, 'rev-parse', 'HEAD'), git(dir, 'status', '--porcelain')];
  const before = workspace();
  const kept = `document.querySelector('[data-toast-id="update-notice"]')`;
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(f.url, appsReady);
    await until(() => f.original.hub.size > 0, 'Apps event stream connected');
    await evaluate(`window.__updateOldDocument = true; ${olderFiles};
      new MutationObserver(() => { if (document.querySelector('[data-ds-error-dialog][open]')) sessionStorage.setItem('test-error-dialog', '1'); })
        .observe(document.body, { childList: true, subtree: true, attributes: true }); void 0;`);
    if (mode === 'app run') f.original.panel.jobs.once('end', job => { if (job.kind === 'update') f.setRun(77); });
    const updated = new Promise<{ state: string }>(resolve => f.original.panel.jobs.on('end', job => { if (job.kind === 'update') resolve(job); }));
    await evaluate(`import('/features/console/rebuild-dialog.ts').then(({ updateInPlace }) => { void updateInPlace(location.origin); })`);
    await evaluate(PRESS_REVIEW_UPDATE);
    // The Update's own Git work can outlast until's bound on a busy computer; only the restart that follows it is bounded.
    assert.equal((await updated).state, 'done');
    if (mode === 'app run') {
      await until(() => evaluate(`${notice}?.textContent.includes('Update installed')`), 'the restart notice while the app runs');
      assert.equal(await evaluate(`!!${kept}`), false, 'no branch notice');
      assert.equal(f.oldRestarts(), 0, 'the panel waits for the app run');
      const stop = await f.request('/api/run/stop', {}); assert.equal(stop.status, 200);
    }
    await until(() => !!f.replacement()?.server.listening, 'replacement listening');
    await until(() => evaluate(`!window.__updateOldDocument && !!document.xrbStatusBar`), 'the reloaded page is up');
    assert.equal(await evaluate(`!!${kept}`), false, 'no branch notice after the restart');
    assert.equal(await evaluate(`sessionStorage.getItem('test-error-dialog')`), null, 'no attention dialog opened');
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#activity-log').innerText.includes('Workspace stayed on its branch')`), false, 'Logs has no branch notice');
    assert.equal(f.oldRestarts(), 1);
    assert.deepEqual(f.stopped, mode === 'app run' ? [77] : []);
    assert.deepEqual(workspace(), before);
  });
});

// XR2-445: a workspace branch that conflicts with the fetched default is held, not failed. Core still updates and the panel
// restarts by itself; Logs name the files (carried across the restart) and no toast or attention dialog opens.
// In a browser tab Chrome loads the restarted page out of sight and then shows it; the held entry must still reach Logs once.
for (const tab of [false, true]) test(`Update that holds a conflicting workspace branch names the files in Logs after the restart and stays quiet${tab ? ' in a browser tab' : ''}`, options, async t => {
  const f = await activationFixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'feature/live');
  await fs.writeFile(path.join(dir, 'shared.txt'), 'mine\n');
  git(dir, 'commit', '-qam', 'Checkpoint: shared');
  await f.workspace.publish('shared.txt', 'theirs\n');
  const workspace = () => [git(dir, 'symbolic-ref', 'HEAD'), git(dir, 'rev-parse', 'HEAD'), git(dir, 'status', '--porcelain')];
  const before = workspace();
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(f.url, appsReady);
    await until(() => f.original.hub.size > 0, 'Apps event stream connected');
    await evaluate(`window.__updateOldDocument = true; ${olderFiles};
      new MutationObserver(() => { if (document.querySelector('[data-ds-error-dialog][open]')) sessionStorage.setItem('test-error-dialog', '1'); })
        .observe(document.body, { childList: true, subtree: true, attributes: true }); void 0;`);
    const updated = new Promise<{ state: string }>(resolve => f.original.panel.jobs.on('end', job => { if (job.kind === 'update') resolve(job); }));
    await evaluate(`import('/features/console/rebuild-dialog.ts').then(({ updateInPlace }) => { void updateInPlace(location.origin); })`);
    await evaluate(PRESS_REVIEW_UPDATE);
    assert.equal((await updated).state, 'done');
    await until(() => !!f.replacement()?.server.listening, 'replacement listening');
    await until(() => evaluate(`!window.__updateOldDocument && !!document.xrbStatusBar`), 'the reloaded page is up');
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    await until(() => evaluate(`document.querySelector('#activity-log').innerText.includes('Workspace branch left as it was. Review the conflicting files in Update: shared.txt.')`), 'Logs names the held file after the restart');
    assert.equal(await evaluate(`!!document.querySelector('[data-toast-id="update-notice"]')`), false, 'no toast');
    assert.equal(await evaluate(`sessionStorage.getItem('test-error-dialog')`), null, 'no attention dialog opened');
    if (tab) assert.ok(await evaluate(`performance.getEntriesByType('navigation')[0].activationStart > 0`), 'the restarted page was loaded out of sight and shown');
    assert.equal(f.oldRestarts(), 1);
    assert.deepEqual(workspace(), before);
    assert.equal(await evaluate(`document.querySelector('#activity-log').innerText.split('Workspace branch left as it was. Review the conflicting files in Update: shared.txt.').length - 1`), 1, 'the held entry is in Logs once');
    assert.equal(await evaluate(`sessionStorage.getItem('panel.updateHeld')`), null, 'the carried entry is spent');
  }, tab ? { tab: true } : {});
});

// Reported defect: with nothing new to apply and the workspace kept on its branch, every Update opened "Update needs
// attention", and its Retry ran the same Update into the same dialog again until the page was reloaded.
test('Updating again with uncommitted work on a workspace branch stays quiet and never opens the attention dialog or offers Retry', options, async t => {
  const f = await activationFixture(t, { coreAdvances: false }), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'feature/local-settings');
  await fs.writeFile(path.join(dir, 'app-draft.json'), '{"draft":true}\n');
  const workspace = () => [git(dir, 'symbolic-ref', 'HEAD'), git(dir, 'rev-parse', 'HEAD'), git(dir, 'status', '--porcelain')];
  const before = workspace();
  const progress = `document.querySelector('[data-ds-rebuild-dialog][open]')`;
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(f.url, appsReady);
    await evaluate(`window.errorDialogs = 0;
      new MutationObserver(() => { if (document.querySelector('[data-ds-error-dialog][open]')) window.errorDialogs++; })
        .observe(document.body, { childList: true, subtree: true, attributes: true }); void 0;`);
    for (const round of [1, 2, 3]) {
      await evaluate(`import('/features/console/rebuild-dialog.ts').then(({ updateInPlace }) => { void updateInPlace(location.origin); })`);
      await until(() => evaluate(`!!${progress}?.querySelector('[data-ds-rebuild-title]').textContent.includes('Already up to date')`), `Update ${round} reviews nothing new`);
      assert.deepEqual(await evaluate(`[...${progress}.querySelectorAll('[data-ds-rebuild-actions] button')].filter(b => b.checkVisibility()).map(b => b.textContent)`), ['Close']);
      assert.equal(await evaluate(`!!document.querySelector('[data-toast-id="update-notice"]')`), false, `Update ${round} shows no notice`);
      await evaluate(`${progress}.querySelector('[data-ds-rebuild-close]').click()`);
      await until(() => evaluate(`!${progress}`), `Update ${round} closes`);
    }
    assert.equal(await evaluate('window.errorDialogs'), 0, 'no attention dialog opened');
    assert.equal(f.oldRestarts(), 0, 'nothing changed, so nothing restarts');
    assert.deepEqual(workspace(), before);
  });
});

test('Apps reloads after Update with a selected broken manifest and missing host status', options, async t => {
  const f = await activationFixture(t);
  for (const [id, manifest] of Object.entries({
    demo: { name: 'Demo', kind: 'app', entry: '.', appSettings: [{ id: 'caption', label: 'Caption', type: 'text', default: 'Example' }] },
    invalid: null,
  })) {
    const dir = path.join(f.workspace.checkout, 'projects', 'unsorted', id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify(manifest));
    await fs.writeFile(path.join(dir, 'index.html'), '<html><body>fixture</body></html>');
  }
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const detail = `document.querySelector('#detail')`;
    const modal = `Array.from(document.querySelectorAll('dialog[open]')).find(dialog => dialog.textContent.includes('Something went wrong'))`;
    const control = `document.querySelector('#run-dock button:not([data-run-pause])')`;
    const caption = `document.querySelector('[name="appSettings.caption"]')`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.panelErrors = [];
      addEventListener('error', event => { if (event.message) window.panelErrors.push(event.message); });
      document.addEventListener('ds-events', event => {
        window.appsEvents = event.detail;
        event.detail.addEventListener('status', status => {
          if (status.data === 'null') window.sawNullStatus = true;
        });
      });
      if (sessionStorage.getItem('test-hold-debug')) {
        const realFetch = window.fetch;
        const debugReady = new Promise(resolve => { window.releaseDebug = resolve; });
        window.fetch = async (url, init) => {
          if (new URL(url, location.href).pathname === '/api/debug') await debugReady;
          return realFetch(url, init);
        };
      }` });
    await navigate(f.url, `!!${caption}`);
    // Leave the old page on the healthy app; the new document restores the persisted selection.
    await evaluate(`window.__updateOldDocument = true; ${olderFiles};
      sessionStorage.setItem('test-hold-debug', '1');
      localStorage.setItem('panel.selected', 'invalid');
      localStorage.setItem('panel.platformSlot.invalid', 'desktop');
      localStorage.setItem('panel.appSettingsTab', 'app');`);
    await f.start();
    await until(() => evaluate(`!window.__updateOldDocument && (!!${modal} || document.querySelector('#dashboard')?.matches(':not([data-loading])'))`), 'Apps finished reloading');
    assert.equal(await evaluate(`${modal}?.textContent ?? null`), null);
    assert.match(await evaluate(`${detail}.querySelector('.errors').textContent`), /manifest must be a JSON object/);
    assert.equal(await evaluate(`${control}.hidden`), true);

    // The dashboard can finish before the Apps EventSource connects while Debug is still loading.
    await evaluate('window.releaseDebug()');
    await until(() => evaluate('window.appsEvents?.readyState === EventSource.OPEN'), 'replacement Apps event stream is open');
    f.replacement()!.hub.send('status', null);
    await until(() => evaluate('window.sawNullStatus'), 'null host status delivered on the replacement stream');
    assert.deepEqual(await evaluate('window.panelErrors'), []);
    await evaluate(`document.querySelector('#projects [data-id="demo"]').click()`);
    await until(() => evaluate(`${caption}?.value === 'Example' && !${control}.hidden`), 'healthy app is still selectable and runnable');
    assert.equal(await evaluate(`${modal}?.textContent ?? null`), null);
  });
});

test('Update activation keeps an Apps page whose files did not change: no dialog, same document, stream reopened on the new panel', options, async t => {
  const f = await activationFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(f.url, appsReady);
    await until(() => f.original.hub.size > 0, 'Apps event stream connected');
    await until(() => evaluate('!!document.xrbUiRevision'), 'the page knows the files it runs');
    await evaluate(`window.__updateOldDocument = true; window.__dialogs = 0;
      new MutationObserver(() => { if (document.querySelector('dialog[open]')) window.__dialogs++; })
        .observe(document.body, { childList: true, subtree: true, attributes: true }); void 0;`);
    await f.start();
    await until(async () => (f.replacement()?.hub.size ?? 0) > 0
      && await evaluate('document.xrbConsole?.events?.readyState === EventSource.OPEN'), 'the stream is open on the replacement');
    assert.equal(await evaluate('!!window.__updateOldDocument'), true, 'the document was not replaced');
    assert.equal(await evaluate('window.__dialogs'), 0, 'no dialog opened');
  });
});

test('a timed-out Update offers a durable Restart that acts on the reachable original panel', options, async t => {
  const f = await activationFixture(t), origin = f.original.panel.instanceId;
  let attempts = 0;
  f.original.panel.onRestart = () => {
    if (++attempts > 1) { void f.replace(); return; }
    // Simulate an attempt that did not stop the original server. Advance both clocks past the wait in this fixture.
    (f.original.panel as unknown as { restartRequestedMs: number }).restartRequestedMs -= 31_000;
  };
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${f.url}/design`, '!!document.xrbStatusBar');
    await evaluate(`(() => { const now = Date.now; Date.now = () => now() + (window.__restartClockOffset ?? 0); window.__updateOldDocument = true; document.xrbUiRevision = 'older-files'; })()`);
    await f.start();
    await until(async () => attempts === 1 && await evaluate(labelShown), 'initial restart in progress');
    await evaluate('window.__restartClockOffset = 31_000');
    await until(() => evaluate(`${notice}?.textContent.includes('Choose Restart to try again.')`), 'reachable recovery guidance');
    // Every toast has the shared Dismiss X now; the recovery stays the notice's one primary action and never times out.
    assert.deepEqual(await evaluate(`[...${notice}.querySelectorAll('button')].map(b => [b.textContent, b.getAttribute('aria-label')])`), [['Restart', null], ['', 'Dismiss']], 'the only working recovery action is the primary Restart');
    await sleep(5200);
    assert.equal(await evaluate(`Array.from(${notice}.querySelectorAll('button')).some(button => button.textContent === 'Restart')`), true);
    await evaluate(click('Restart'));
    await until(() => !!f.replacement()?.server.listening, 'replacement after restart retry');
    await until(() => evaluate(`!window.__updateOldDocument && !document.xrbPanelRestarting && !!document.xrbStatusBar`), 'new page reloaded');
    assert.equal(attempts, 2);
    assert.deepEqual(f.posts, [origin]); assert.equal(f.replacementRestarts(), 0);
  });
});

test('failed startup preparation leaves durable relaunch guidance without posting to a replacement', options, async t => {
  const f = await activationFixture(t);
  let preparerPosts = 0;
  const preparer = createPreparer((req, res) => {
    if (req.method === 'POST') preparerPosts++;
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/preparing') res.end(JSON.stringify({ preparing: true, failed: 'Test startup preparation failed.' }));
    else { res.statusCode = 503; res.end('{}'); }
  });
  let closing: Promise<unknown> | undefined;
  t.after(async () => { await closing; await new Promise<void>(resolve => preparer.close(() => resolve())); });
  f.original.panel.onRestart = () => {
    closing = f.original.close().then(() => new Promise<void>((resolve, reject) => {
      preparer.once('error', reject);
      preparer.listen(f.original.port, '127.0.0.1', resolve);
    }));
  };
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${f.url}/design`, '!!document.xrbStatusBar');
    await f.start();
    await until(() => evaluate(`${notice}?.textContent.includes('Relaunch the panel using the same shortcut or command')`), 'unreachable recovery guidance');
    await sleep(5200);
    assert.match(await evaluate(`${notice}.textContent`), /Test startup preparation failed/);
    assert.equal(await evaluate(`Array.from(${notice}.querySelectorAll('button')).some(button => button.textContent === 'Restart')`), false);
    await evaluate(click('Check again'));
    await until(() => evaluate(`${notice}?.textContent.includes('Relaunch the panel')`), 'manual check keeps recovery visible');
    assert.deepEqual(f.posts, []); assert.equal(preparerPosts, 0);
  });
});

// XR2-445 "they get updates, rebuild to a new core and I just continue working": a live branch with its own commit and an
// uncommitted edit takes the incoming commit as a merge, the workspace rebuilds, the panel restarts by itself and nothing asks for attention.
test('Update that merges the default into a live branch rebuilds, restarts by itself and stays quiet', options, async t => {
  const f = await activationFixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'feature/live');
  await fs.writeFile(path.join(dir, 'mine.txt'), 'checkpoint\n');
  git(dir, 'add', 'mine.txt'); git(dir, 'commit', '-qm', 'Checkpoint: mine');
  await fs.writeFile(path.join(dir, 'draft.txt'), 'uncommitted\n');
  await f.workspace.publish('incoming.txt', 'from the default branch\n');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(f.url, appsReady);
    await until(() => f.original.hub.size > 0, 'Apps event stream connected');
    await evaluate(`window.__updateOldDocument = true; ${olderFiles};
      new MutationObserver(() => { if (document.querySelector('[data-ds-error-dialog][open]')) sessionStorage.setItem('test-error-dialog', '1'); })
        .observe(document.body, { childList: true, subtree: true, attributes: true }); void 0;`);
    const updated = new Promise<{ state: string }>(resolve => f.original.panel.jobs.on('end', job => { if (job.kind === 'update') resolve(job); }));
    await evaluate(`import('/features/console/rebuild-dialog.ts').then(({ updateInPlace }) => { void updateInPlace(location.origin); })`);
    await evaluate(PRESS_REVIEW_UPDATE);
    assert.equal((await updated).state, 'done');
    await until(() => !!f.replacement()?.server.listening, 'replacement listening');
    await until(() => evaluate(`!window.__updateOldDocument && !!document.xrbStatusBar`), 'the reloaded page is up');
    assert.equal(f.oldRestarts(), 1);
    await until(() => f.builds.includes('workspace'), 'the merged workspace rebuilt');
    assert.equal(await evaluate(`!!document.querySelector('[data-toast-id="update-notice"]')`), false, 'no notice toast');
    assert.equal(await evaluate(`sessionStorage.getItem('test-error-dialog')`), null, 'no attention dialog opened');
    assert.equal(git(dir, 'rev-list', '--parents', '-n', '1', 'HEAD').split(' ').length, 3, 'HEAD is a merge commit');
    assert.equal(git(dir, 'show', 'HEAD:incoming.txt'), 'from the default branch');
    assert.equal(git(dir, 'status', '--porcelain'), '?? draft.txt');
  });
});

for (const failed of [false, true]) test(`an Update changing an extension keeps its tab and control until ${failed ? 'restart fails' : 'the replacement answers'}`, options, async t => {
  const replacementRead = Promise.withResolvers<void>();
  let replacementRequested = false;
  const f = await activationFixture(t, {
    async prepareReplacement(server) {
      await server.panel.loadInitialServices();
      interceptReads(server, (route, response, forward) => {
        if (route?.split('?')[0] !== '/api/panel-extensions') return false;
        replacementRequested = true;
        void replacementRead.promise.then(() => { if (!response.destroyed) forward(); });
        return true;
      });
    },
  });
  try {
    await writeStationPlugin(f.workspace.publisher);
    git(f.workspace.publisher, 'add', '.'); git(f.workspace.publisher, 'commit', '-qm', 'station plugin'); git(f.workspace.publisher, 'push', '-q', 'origin', 'HEAD:main');
    git(f.workspace.checkout, 'pull', '-q', '--no-rebase');
    const extensionFile = 'plugins/station/extension.mjs';
    await f.workspace.publish(extensionFile, `${await fs.readFile(path.join(f.workspace.publisher, extensionFile), 'utf8')}\n// updated module\n`);
    await writeWorkspaceFile(f.workspace.checkout, 'projects/apps/viewer/app.json', { name: 'Viewer', kind: 'app', entry: 'dist' });
    await writeWorkspaceFile(f.workspace.checkout, 'projects/apps/viewer/dist/index.html', '<title>Viewer</title>');
    await f.original.panel.loadInitialServices();
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const proof = process.env.XRB_PROOF_DIR;
      if (proof && !failed) await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const snap = async (phase: string) => {
        if (!proof || failed) return;
        await fs.mkdir(proof, { recursive: true });
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(proof, `extension-update-${phase}.png`), Buffer.from(data, 'base64'));
      };
      const tab = `[data-console-item="plugin-workspace-station-recordings"]`;
      const camera = `.ds-run-extension button`;
      await navigate(f.url, `document.body.hasAttribute('data-panel-loaded') && !!document.querySelector('${tab}') && !!document.querySelector('${camera}')`);
      await until(() => evaluate(`!!JSON.parse(localStorage.getItem('panel.lastExtensions') || '{}')['workspace:station']`), 'extension drawing is remembered');
      const memory = await evaluate(`localStorage.getItem('panel.lastExtensions')`);
      await snap('before');
      await f.start(123);
      assert.match(await fs.readFile(path.join(f.workspace.checkout, extensionFile), 'utf8'), /updated module/, 'Update installed the changed extension');
      const retired = await f.request('/api/panel-extensions').then(r => r.json());
      assert.equal(retired.updateRestartPending, true);
      assert.equal(retired.extensions.some((entry: { key: string }) => entry.key === 'workspace:station'), false, 'the old server refuses changed code');
      const refused = await f.request('/api/panel-extensions/workspace%3Astation/state');
      assert.equal(refused.status, 404, 'retired operations remain unavailable');
      f.original.hub.send('plugins-changed', {});
      await until(() => evaluate(`!!document.querySelector('${tab}') && !!document.querySelector('${camera}') && document.querySelector('${camera}').disabled`), 'the old page retains its disabled extension controls');
      await snap('waiting');
      assert.equal(await evaluate(`document.querySelector('${camera}').dataset.tooltip`), 'Refreshing');
      assert.equal(await evaluate(`localStorage.getItem('panel.lastExtensions')`), memory, 'the shortened old list is not remembered');
      if (failed) {
        await evaluate(`document.dispatchEvent(new CustomEvent('ds-update-restart', {detail:{phase:'failed'}}))`);
        await until(() => evaluate(`!document.querySelector('${tab}') && !document.querySelector('${camera}')`), 'a failed restart releases the retired extension');
      }
      f.setRun(null);
      await until(() => replacementRequested, 'the replacement extension read starts');
      if (!failed) assert.equal(await evaluate(`!!document.querySelector('${tab}') && !!document.querySelector('${camera}')`), true, 'controls remain drawn while the replacement answers');
      replacementRead.resolve();
      await until(() => evaluate(`!!document.querySelector('${tab}') && !!document.querySelector('${camera}') && !document.querySelector('${camera}').disabled`), 'the replacement restores the live extension');
      await snap('after');
    });
  } finally { replacementRead.resolve(); }
});
