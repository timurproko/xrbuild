// Source: XR2-598 - after an Update the page showed "Rebuild needed" for a plugin change the panel loads by itself
// once running work ends, while the status bar showed no Rebuild.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 };

// The host binary reads as built and current, as on a working install (the temporary core has none). Whether components
// need a rebuild stays the panel's own answer. The log keeps every toast and each time the status bar starts showing Rebuild.
const pageScript = `
window.__log = [];
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const route = new URL(String(input instanceof Request ? input.url : input), location.href).pathname;
  if (route !== '/api/host') return realFetch(input, init);
  const host = await (await realFetch(input, init)).json();
  window.__hostReads = (window.__hostReads ?? 0) + 1;
  return Response.json({ ...host, exists: true, outdated: false, appsNeedRebuild: [] });
};
let rebuildShown = false;
new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) if (node.classList?.contains('xrb-toast')) window.__log.push({ id: node.dataset.toastId, text: node.textContent });
  const rebuild = document.querySelector('[data-status-item="rebuild"]'), shown = !!rebuild && !rebuild.hidden && rebuild.dataset.needed === 'true';
  if (shown && !rebuildShown) window.__log.push({ id: 'status-bar-rebuild', text: rebuild.dataset.tooltip });
  rebuildShown = shown;
}).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'data-needed'] });
`;

test('an Update that changes plugin files raises no plugin-services toast before or after the restart', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'repro-update-toast' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo, { recursive: true });
  const dir = path.join(workspace, 'plugins/sample-input');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'input', title: 'Sample Input', version: '0.1.0' }));
  const app = createServer({ repo, workspace, port: await freePort() });
  app.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());

  let revision = 'r0';
  app.panel.discoverPluginServices = async () => ({ revision, code: new Map(), roots: [], problem: null });
  // The real panel rescans on a read at most every 30 s; a long Update or plugin build always spans one. Shorten it here.
  app.panel.discoveryMaxAgeMs = 500;
  await app.panel.synchronizePluginServices(true);
  const pollUntilPending = async () => { for (let i = 0; i < 40 && !app.panel.pluginServiceStatus().waiting; i++) { app.hub.send('projects-changed', {}); await sleep(250); } };
  const ready = `document.querySelector('#plugin-nav')?.innerText.includes('Sample Input') && document.body.dataset.panelLoaded !== undefined`;

  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: pageScript });
    // Phase 1, the page before the restart: Update runs, changes plugin files, ends, and the panel prepares its restart.
    await navigate(app.url + 'plugins/', ready);
    await sleep(1000);
    const update = Promise.withResolvers<void>();
    const updateJob = app.panel.jobs.start('update', null, 'update', () => update.promise);
    await sleep(800);
    revision = 'r1';
    await pollUntilPending();
    assert.equal(app.panel.pluginServiceStatus().waiting, true, 'the panel defers loading the changed plugin files');
    await sleep(1000);
    // A restart begins when the panel is idle; the warm replacement then prepares for a few seconds.
    (app.panel as unknown as { restartPreparing: boolean }).restartPreparing = true;
    update.resolve(); await app.panel.jobs.wait(updateJob);
    await sleep(3500);
    const before = await evaluate('window.__log');
    (app.panel as unknown as { restartPreparing: boolean }).restartPreparing = false;
    // The new panel starts with its services loaded from the updated files: nothing pending.
    await app.panel.synchronizePluginServices(true).catch(() => {});
    await sleep(600);
    await app.panel.synchronizePluginServices(true).catch(() => {});

    // Phase 2, the new panel: it starts "Finish workspace plugins after Update" before it answers, so the page arrives while
    // it runs. The plugin build changes files discovery watches; the job's end starts the embedded project refresh.
    const finish = Promise.withResolvers<void>();
    const finishJob = app.panel.jobs.start('update', null, 'Finish workspace plugins after Update', () => finish.promise);
    await navigate(app.url + 'plugins/', ready);
    await sleep(800);
    revision = 'r2';
    await pollUntilPending();
    assert.equal(app.panel.pluginServiceStatus().waiting, true, 'the panel defers loading the changed plugin files');
    await sleep(1000);
    finish.resolve(); await app.panel.jobs.wait(finishJob);
    const refresh = Promise.withResolvers<void>();
    const refreshJob = app.panel.jobs.start('project-refresh', null, 'update embedded projects (after Update)', () => refresh.promise);
    await sleep(2500);
    refresh.resolve(); await app.panel.jobs.wait(refreshJob);
    await sleep(3000);
    const after = await evaluate('window.__log');

    const toasts = (log: { id: string }[]) => log.filter(entry => entry.id === 'plugin-services');
    assert.deepEqual(toasts(before), [], 'no toast on the page before the restart');
    assert.deepEqual(toasts(after), [], 'no toast on the page after the restart');
    assert.equal(app.panel.pluginServiceStatus().pending, false, 'the services loaded once the work ended');
  });
});

// The same Update seen from an app's Build tab: the wait locks neither Publish nor Build until a rebuild, so the status bar
// shows no Rebuild and no "Rebuild needed" toast appears, while the Update runs or after it.
test('an Update that changes plugin files shows no Rebuild in the status bar or on an app\'s Build tab', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'update-build-tab' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo, { recursive: true });
  const dir = path.join(workspace, 'plugins/sample-input');
  await fs.mkdir(dir, { recursive: true });
  const declare = (version: string) => fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'input', title: 'Sample Input', version }));
  await declare('0.1.0');
  const project = path.join(workspace, 'projects/unsorted/demo');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', display: 'desktop', platform: 'station', inputs: ['mouse'] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Demo</title>');
  const app = createServer({ repo, workspace, port: await freePort() });
  app.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());
  await app.panel.synchronizePluginServices(true);
  // A Station packager, as a platform plugin loads one, gives the app a Build tab. A deferred reload keeps it loaded.
  app.panel.packagers = { found: [{ dir: repo, packager: { name: 'station', label: 'Station', needs: { built: true }, validate: () => [], build: async () => { throw new Error('fixture: no build'); },
    identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }] } as never }], problems: [] };

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    const buildShown = `document.querySelector('[data-surface="build"]')?.getAttribute('aria-selected') === 'true' && document.body.dataset.panelLoaded !== undefined`;
    // Build waiting for plugin services: its button disabled, with why on hover.
    const locked = `!!document.querySelector('[data-services-wait]')`;
    const barTooltip = `document.querySelector('[data-status-item="rebuild"]')?.dataset.tooltip`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: pageScript });
    await navigate(app.url + '?project=demo', `!!document.querySelector('[data-surface="build"]') && document.body.dataset.panelLoaded !== undefined`);
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(buildShown, 'the app shows its Build tab');
    assert.equal(await evaluate(locked), false, 'Build is usable before the Update');

    // The panel after the restart: "Finish workspace plugins after Update" changes plugin files, and the page arrives meanwhile.
    const finish = Promise.withResolvers<void>();
    const finishJob = app.panel.jobs.start('update', null, 'Finish workspace plugins after Update', () => finish.promise);
    onTeardown(t, () => { finish.resolve(); });
    await declare('0.2.0');
    await app.panel.synchronizePluginServices(true);
    assert.equal(app.panel.pluginServiceStatus().waiting, true, 'the panel defers loading the changed plugin files');
    await navigate(app.url + '?project=demo', buildShown);
    await until(`${barTooltip} === 'Update in progress'`, 'the status bar shows the Update');
    assert.equal(await evaluate(locked), false, 'Build does not wait for a rebuild while the Update runs');

    // The Update ends and the embedded project refresh runs: the page reads the host again while the change still waits.
    const hostReads = await evaluate('window.__hostReads') as number;
    finish.resolve(); await app.panel.jobs.wait(finishJob);
    const refresh = Promise.withResolvers<void>();
    const refreshJob = app.panel.jobs.start('project-refresh', null, 'update embedded projects (after Update)', () => refresh.promise);
    onTeardown(t, () => { refresh.resolve(); });
    await until(`window.__hostReads > ${hostReads} && ${barTooltip} !== 'Update in progress'`, 'the status bar reads the host after the Update');
    assert.equal(app.panel.pluginServiceStatus().waiting, true, 'the change still waits for the refresh');
    assert.equal(await evaluate(locked), false, 'Build does not wait for a rebuild after the Update');
    refresh.resolve(); await app.panel.jobs.wait(refreshJob);
    for (let i = 0; i < 50 && app.panel.pluginServiceStatus().pending; i++) { await app.panel.synchronizePluginServices(true); await sleep(100); }
    assert.equal(app.panel.pluginServiceStatus().pending, false, 'the services loaded once the work ended');

    const shown = (await evaluate('window.__log') as { id: string }[]).filter(entry => entry.id === 'status-bar-rebuild' || entry.id === 'components-rebuild');
    assert.deepEqual(shown, [], 'no Rebuild in the status bar and no Rebuild needed toast');
  });
});
