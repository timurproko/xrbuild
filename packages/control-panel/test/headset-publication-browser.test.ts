// Build > Headset has two states: the app has no live publication (Build refused, with one warning line) or it has one
// (Build proceeds). The state is the publication status the Publish tab shows; the server refuses on its own.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { packager as desktopPackager } from '@xr-build/desktop-package/testing';
import { readProject } from '../src/projects.ts';
import { writeBuildReceipt } from '../src/publication.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { copyPanelRuntimeModules } from './component-settings.fixture.ts';

const UNPUBLISHED = 'Publish this app before building for Headset.';

test('Build > Headset is refused until the app is published, says so in one warning line, and proceeds once it is', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'headset-pub-browser' }));
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await copyPanelRuntimeModules(repo);
  const dir = path.join(workspace, 'projects/Apps/glasses');
  const write = async (file: string, value: string) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, value); };
  await write(path.join(dir, 'app.json'), JSON.stringify({ name: 'Glasses', kind: 'app', entry: 'dist', target: 'webxr', platform: 'headset',
    headset: { hands: true, controllers: false, handRay: true, controllerModels: 'simple' },
    appSettings: [{ id: 'music', label: 'Music', type: 'toggle', default: true }],
    plugins: { headset: { id: 'com.example.glasses', version: '0.2.0', title: 'Saved package title', embed: 'false' } }, publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'glasses' } }));
  await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>glasses</body></html>');
  const project = (await readProject(dir, 'glasses', 'Apps'))!;
  await writeBuildReceipt(workspace, 'glasses', project.manifestMtimeMs, path.join(dir, 'dist'));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  const initialCheck = Promise.withResolvers<void>();
  onTeardown(t, () => initialCheck.resolve());
  let status: any = { state: 'unpublished', selectedUrl: '' };
  const publishedPages: string[] = [];
  let failNext = false;
  const publisher: any = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [], status: async () => { await initialCheck.promise; return status; },
    publish: async (options: any) => { if (failNext) { failNext = false; throw new Error('Temporary fixture failure'); } publishedPages.push(await fs.readFile(path.join(options.app, 'index.html'), 'utf8')); status = { state: 'published', selectedUrl: 'https://example.test/apps/glasses/', deployedSlug: 'glasses', publishedMs: 1000 }; return {}; }, unpublish: async () => ({}) };
  server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
  server.panel.packagers = { found: [{ dir: repo, packager: desktopPackager }, { dir: workspace, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' }, packager: { name: 'headset', label: 'Headset', target: 'webxr',
    identityFields: [{ key: 'id', label: 'Package ID', kind: 'text', required: true, hidden: true }, { key: 'title', label: 'Title', kind: 'text', required: false }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], build: async () => { throw new Error('not built in this test'); } } } as any], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const client = runSettingsClient(server.url), values = { general: { inputs: ['controller'], handRay: false, controllerModels: 'off' } };
  const added = await client.addPreset('glasses', 'headset', 'Controllers', values);
  {  // the server and workspace are released by the test's teardown, in that order
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        // The page opens the app it had selected: this one, not the bundled apps.
        localStorage.setItem('panel.view', 'projects'); localStorage.setItem('panel.selected', 'glasses');
        window.__publishRequests = []; const originalFetch = fetch; window.fetch = (...args) => {
          if (args[1]?.method === 'POST' && String(args[0]).endsWith('/publish')) window.__publishRequests.push(JSON.parse(args[1].body));
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string, tries = 150) => { for (let i = 0; i < tries; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(`${expression}: ${await evaluate(`document.querySelector('#detail')?.innerText`)}`); };
      const open = async () => {
        // Build choices come from plugin discovery, not from the presence of the tab button.
        await navigate(server.url, `!!document.querySelector('body[data-panel-loaded] [data-surface="build"]:enabled')`);
        if (!await evaluate(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected') === 'true'`)) {
          await evaluate(`document.querySelector('[data-surface="build"]').click()`);
        }
        await until(`document.querySelector('[data-surface="build"]')?.getAttribute('aria-selected') === 'true' && !!document.querySelector('[data-choice="webxr:headset"]')`);
        if (!await evaluate(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`)) await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
        await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`);
      };
      const jobsBefore = server.panel.jobs.list().length;

      await open();
      await until(`!!document.querySelector('#act-version') && !!document.querySelector('#act-package:disabled')`);
      assert.equal(await evaluate(`!!document.querySelector('[data-package-publication-text]')`), false, 'the form does not hide while publication is still unknown');
      initialCheck.resolve();
      await until(`document.querySelector('[data-package-publication-text] .item-message')?.textContent === ${JSON.stringify(UNPUBLISHED)}`);
      assert.equal(await evaluate(`!!document.querySelector('#act-package')`), false, 'known unpublished shows the notice instead of Build');
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false, 'the selected published mode remains editable');
      const spacing = await evaluate(`(() => { const notice = document.querySelector('[data-package-publication-text]'), toolbar = document.querySelector('#settings .settings-toolbar'), card = toolbar.closest('.project-hero');
        const n = notice.getBoundingClientRect(), c = card.getBoundingClientRect();
        return [n.top - toolbar.getBoundingClientRect().bottom, c.bottom - n.bottom - parseFloat(getComputedStyle(card).borderBottomWidth)]; })()`);
      t.diagnostic(`Build warning inset (CSS px above/below): ${JSON.stringify(spacing)}`);
      assert.deepEqual(spacing, [16, 16], 'the Build row uses the same spacing as the Run warning');

      // The server refuses on its own when the page is bypassed, before any job.
      for (let i = 0; i < 100 && JSON.parse(await fs.readFile(path.join(dir, 'app.json'), 'utf8')).platform !== 'headset'; i++) await sleep(100);
      const direct = await evaluate(`fetch('/api/projects/glasses/portable-run/build').then(r => r.json()).then(({ receipt }) => fetch('/api/projects/glasses/package', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ receipt, version: '0.2.1' }) })).then(async r => r.status + ' ' + await r.text())`);
      assert.match(String(direct), /^409 .*Publish the app first/);
      assert.equal(server.panel.jobs.list().length, jobsBefore, 'a refused Build starts no job');

      await evaluate(`document.querySelector('[data-open-publish-tab]').click()`);
      await until(`document.querySelector('[data-surface="publish"]')?.getAttribute('aria-selected') === 'true' && !!document.querySelector('[name="publication.publisher"]')`);
      assert.deepEqual(await evaluate(`[document.querySelector('.project-hero').dataset.projectId, document.activeElement?.dataset.surface, window.__publishRequests.length]`),
        ['glasses', 'publish', 0], 'the warning only opens and focuses the Publish tab for the same app');
      assert.equal(server.panel.jobs.list().length, jobsBefore);

      // Published (from the Publish tab, where the app sits on its Run platform): Build > Headset proceeds.
      const done = await server.panel.jobs.wait(await server.panel.publish((await readProject(dir, 'glasses', 'Apps'))!));
      assert.equal(done.state, 'done', done.error ?? '');
      await open();
      await until(`!!document.querySelector('#act-package:not(:disabled)')`);
      assert.deepEqual(await evaluate(`[document.querySelector('#build-settings input[name="plugins.headset.title"]').value, document.querySelector('#act-version').value]`), ['Saved package title', '0.2.0']);
      assert.equal(await evaluate(`!!document.querySelector('[data-package-publication-text]')`), false);
      assert.doesNotMatch(await evaluate(`document.querySelector('#build-settings').innerText`), /take effect after re-publishing|rebuilding the launcher alone/i, 'Build omits the re-publishing hint');

      const pageCount = async (count: number) => {
        for (let i = 0; i < 150 && publishedPages.length < count; i++) await sleep(100);
        assert.equal(publishedPages.length, count, JSON.stringify(server.panel.jobs.list()));
      };
      const publishFromUi = async (count: number) => {
        await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
        await until(`!!document.querySelector('#act-publish:not(:disabled), #act-update:not(:disabled)')`);
        assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="headsetInputs"]')`), true, 'Publish shows the same Settings card, with Headset General');
        await evaluate(`document.querySelector('#act-publish, #act-update').click()`);
        await until(`window.__publishRequests.length === ${count}`);
      };
      // The page sends what it showed, never values of its own.
      const sent = async (index: number) => { const body: any = await evaluate(`window.__publishRequests[${index}]`); assert.deepEqual(Object.keys(body), ['receipt']); assert.equal(body.receipt.platform, 'headset'); return body.receipt.revision; };
      await publishFromUi(1);
      await pageCount(2);
      await until(`!document.querySelector('#job-progress-close').hidden`);
      const first = await sent(0);
      assert.match(publishedPages.at(-1)!, /__APP_XR_INPUTS__=\{"hands":true,"controllers":false,"handRay":true,"controllerModels":"realistic","mode":"mr","pointer":\{"rayColor":"#ffffff","rayDot":true,"dotStyle":"dot","dotScale":1,"dotColor":"#7cc4ff"\}\}/, 'models for controllers that are off have no effect');
      await evaluate(`document.querySelector('#job-progress-close').click()`);

      // Select a saved preset through the real menu, then reload before publishing.
      await open();
      const runPresets = `document.querySelector('.component-settings-card .run-presets-menu')`;
      await until(`!!${runPresets}?.querySelector('[data-presets-button]:not(:disabled)')`);
      await evaluate(`${runPresets}.querySelector('[data-presets-button]').click()`);
      await until(`!!${runPresets}.querySelector('[data-preset-id="${added}"]')`);
      await evaluate(`${runPresets}.querySelector('[data-preset-id="${added}"]').click()`);
      await until(`document.querySelector('#component-settings [name="headsetControllerModels"]')?.value === 'off'`);
      await until(`fetch('/api/projects/glasses/portable-run').then(r=>r.json()).then(v=>v.choice.kind==='preset'&&v.choice.name==='Controllers')`);
      await open(); // full page load restores both the shared slot and the Headset preset preference
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`);
      await navigate(server.url, `!!document.querySelector('#act-publish:not(:disabled)')`); // a cold Publish load
      await publishFromUi(1); // request capture is document-local and reset by reload
      await pageCount(3);
      await until(`!document.querySelector('#job-progress-close').hidden`);
      const second = await sent(0); assert.notEqual(second, first);
      assert.match(publishedPages.at(-1)!, /__APP_XR_INPUTS__=\{"hands":false,"controllers":true,"handRay":false,"controllerModels":"off","mode":"mr","pointer":\{"rayColor":"#ffffff","rayDot":true,"dotStyle":"dot","dotScale":1,"dotColor":"#7cc4ff"\}\}/);
      await evaluate(`document.querySelector('#job-progress-close').click()`);

      // Retry captures the same Headset preset instead of the current Publish platform.
      failNext = true;
      await publishFromUi(2);
      await until(`!document.querySelector('#job-progress-retry').hidden`);
      await evaluate(`document.querySelector('#job-progress-retry').click()`);
      await until(`window.__publishRequests.length === 3`);
      await pageCount(4);
      await until(`!document.querySelector('#job-progress-close').hidden`);
      assert.equal(await sent(2), second);
      await evaluate(`document.querySelector('#job-progress-close').click()`);
      await open();
      await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]') && !!document.querySelector('#build-settings')`);
      assert.doesNotMatch(await evaluate(`document.querySelector('#build-settings').innerText`), /App settings take effect after re-publishing/i, 'Desktop Build omits the re-publishing hint');
      // The page shows the press before it saves the shared slot and then the build target. A save still running when the
      // panel closes writes into the workspace while teardown removes it, so the test ends once the panel holds both.
      const saved = async () => { const { manifest } = (await client.request('GET', '/api/projects/glasses')).json as any; return `${(await client.view('glasses')).platform} ${manifest.target ?? 'host'}:${manifest.platform ?? ''}`; };
      let holds = '';
      for (let i = 0; i < 100 && (holds = await saved()) !== 'desktop host:'; i++) await sleep(50);
      assert.equal(holds, 'desktop host:', 'a press on Build saves Desktop as the slot and the build target');

      // An Update leaves the panel's plugin services away until it restarts (sources newer than the loaded code): a page opened then
      // draws the same Publish tab and Headset platform from its last known facts, and only Build and Publish wait.
      await open();
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`);
      const drawn = () => evaluate(`JSON.stringify({ tabs: [...document.querySelectorAll('[data-surface]')].map(tab => tab.dataset.surface + (tab.disabled ? ':disabled' : '')),
        platforms: [...document.querySelectorAll('.platform-options [data-choice]')].map(choice => choice.dataset.choice) })`).then(value => JSON.parse(String(value)));
      const ready = await drawn();
      assert.equal(ready.tabs.some((tab: string) => tab.startsWith('publish')), true, 'the Publish tab is drawn while ready');
      assert.equal(ready.platforms.includes('webxr:headset'), true, 'Headset is drawn while ready');
      const screenshot = async (name: string) => {
        const evidence = process.env.XRB_EVIDENCE_DIR;
        if (evidence) await fs.writeFile(path.join(evidence, `${name}.png`), Buffer.from(((await send('Page.captureScreenshot', { format: 'png' })) as { data: string }).data, 'base64'));
      };
      await screenshot('update-restart-ready');
      // The refusal comes from a real scan that finds sources newer than the code the panel loaded, never from set fields.
      const panel = server.panel as any, discover = panel.discoverPluginServices.bind(panel);
      panel.discoveryMaxAgeMs = 0; panel.codeChanged = () => true;
      panel.discoverPluginServices = async (...args: unknown[]) => ({ ...(await discover(...args)), revision: 'newer-sources' });
      await panel.synchronizePluginServices(true).catch(() => {});
      assert.equal(panel.pluginServiceStatus().recovery, 'restart');
      assert.equal(panel.pluginServicesAbsent(), true);
      await navigate(server.url, `!!document.querySelector('body[data-panel-loaded] [data-surface="build"]')`);
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await screenshot('update-restart-absent');
      const absent = await drawn();
      assert.deepEqual(absent.platforms, ready.platforms, 'the same platforms are drawn while the services are away');
      assert.deepEqual(absent.tabs.map((tab: string) => tab.replace(':disabled', '')), ready.tabs.map((tab: string) => tab.replace(':disabled', '')), 'the same tabs are drawn');
      assert.equal(await evaluate(`!!document.querySelector('#act-package:disabled')`), true, 'only the action that needs the services waits');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`!!document.querySelector('#act-publish:disabled')`);
      assert.equal(await evaluate(`[...document.querySelectorAll('[data-surface]')].filter(tab => tab.disabled).length`), 0, 'no tab is disabled: Build and Publish are the only things that wait');
    });
  }
});
