import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { JobRunner } from '../src/jobs.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { runSettingsClient, withReceipt } from './run-settings.client.ts';

const sampleManifest = { name: 'Source sample', kind: 'app', entry: 'dist', inputs: ['mouse'] };

async function fixture(t: TestContext, { browser = false } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'source-ui' }), workspace = path.join(root, 'workspace'), core = path.join(root, 'core');
  await fs.mkdir(core);
  if (browser) {
    const runtime = 'packages/runtime/src';
    for (const name of ['controller-schemas.ts', 'controller-mapping.ts', 'interaction/core/cursor-drawing.ts']) {
      const target = path.join(core, runtime, name);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(REPO, runtime, name), target);
    }
  }
  const put = async (name: string, text: string) => { const file = path.join(workspace, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); };
  await put('package.json', JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  await put('projects/unsorted/sample/app.json', JSON.stringify(sampleManifest));
  await put('projects/unsorted/sample/package.json', JSON.stringify({ name: 'sample', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  await put('projects/unsorted/sample/index.html', '<html><head></head><body>Source sample</body></html>');
  await put('projects/unsorted/sample/runtime/package.json', JSON.stringify({ name: '@app/runtime', version: '1.0.0' }));
  await put('projects/unsorted/sample/runtime/src/index.js', 'export const ready = true;');
  await put('pnpm-lock.yaml', `lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  projects/unsorted/sample:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  projects/unsorted/sample/runtime: {}\n`);
  const server = createServer({ repo: core, workspace, port: await freePort() });
  const opened: string[] = []; server.panel.openInShell = target => { opened.push(target); };
  // A page lists packages again when an exported ZIP appears, and the listing reads each new ZIP with Windows' tar, which
  // holds it without delete sharing. close() stops waiting for requests at its shutdown limit, which a slow runner reaches
  // mid-read, so the folder is removed only after every listing has ended.
  const listings: Promise<unknown>[] = [], list = server.panel.packages.list.bind(server.panel.packages);
  server.panel.packages.list = () => { const listing = list(); listings.push(listing); return listing; };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, async () => { await server.close(); await Promise.allSettled(listings); });
  return { server, root, workspace, opened, put };
}

test('source exports exclude concurrent jobs', () => {
  const jobs = new JobRunner();
  const job = jobs.start('source-export', 'sample', 'export', async () => {});
  for (const kind of ['web-build', 'host-rebuild', 'package', 'publication', 'source-export'] as const) assert.match(jobs.conflict(kind, 'other')!, /source export cannot overlap/);
  assert.equal(job.kind, 'source-export');
});

test('HTTP source export is a job, opens output only on success and reports gate failures', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t);
  const post = async () => fetch(`${f.server.url}api/projects/sample/export-source`, { method: 'POST', headers: { Origin: new URL(f.server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(await withReceipt(f.server.url, 'POST', '/api/projects/sample/export-source')) });
  const response = await post(); assert.equal(response.status, 202);
  const summary = await response.json() as { id: number };
  const job = await f.server.panel.jobs.wait(f.server.panel.jobs.get(summary.id)!);
  assert.equal(job.state, 'done', job.error ?? ''); assert.equal(job.kind, 'source-export');
  assert.deepEqual(f.opened, [path.join(f.workspace, 'builds/source')]);
  assert.ok(job.lines.some(line => /pipeline: verify source/.test(line)));
  const first = await fs.readdir(path.join(f.workspace, 'builds/source'));
  await f.put('projects/unsorted/sample/leak.ts', 'const marker = "xrb-leak";');
  const failedResponse = await post(); assert.equal(failedResponse.status, 202);
  const failedSummary = await failedResponse.json() as { id: number };
  const failed = await f.server.panel.jobs.wait(f.server.panel.jobs.get(failedSummary.id)!);
  assert.equal(failed.state, 'failed'); assert.match(failed.error!, /leak.ts: build-tool marker/);
  assert.equal(f.opened.length, 1);
  assert.deepEqual(await fs.readdir(path.join(f.workspace, 'builds/source')), first);
});

// Control-panel spec: the project tools keep the manifest link and start a logged source export.
test('project tools preserve JSON, keyboard dismissal and source export progress', { skip: !process.env.XRB_TEST_BROWSER || process.platform !== 'win32', timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t, { browser: true });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    const openMenu = () => evaluate(`document.querySelector('#project-tools').click()`);
    const press = async (key: string) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
    };
    const refreshWithName = async (name: string) => {
      await f.put('projects/unsorted/sample/app.json', JSON.stringify({ ...sampleManifest, name }));
      f.server.hub.send('projects-changed', {});
      await until(`document.querySelector('.proj[data-id="sample"] .name')?.textContent === ${JSON.stringify(name)}`);
    };
    await navigate(f.server.url, `!!document.querySelector('#project-tools')`);
    for (let i = 0; i < 100 && !f.server.hub.size; i++) await sleep(20);
    assert.ok(f.server.hub.size, 'the page is listening for project changes');
    await openMenu();
    assert.equal(await evaluate(`document.querySelector('#project-tools').getAttribute('aria-expanded')`), 'true');
    assert.equal(await evaluate(`document.querySelector('#project-tools-menu').hidden`), false);
    await press('ArrowDown');
    assert.equal(await evaluate(`document.activeElement.id`), 'export-source');
    await refreshWithName('Source sample renamed');
    assert.equal(await evaluate(`document.querySelector('#project-tools').getAttribute('aria-expanded')`), 'true');
    assert.equal(await evaluate(`document.querySelector('#project-tools-menu').hidden`), false);
    assert.equal(await evaluate(`document.activeElement.id`), 'export-source', 'the open menu keeps focus through a project refresh');
    assert.deepEqual(await evaluate(`['#export-source', '#open-manifest'].map(id => document.querySelector(id)?.textContent)`), ['Export ZIP…', 'Open JSON…']);
    assert.ok(await evaluate(`document.querySelector('#open-manifest').href.endsWith('/projects/unsorted/sample/app.json')`));
    await press('Escape');
    await until(`document.querySelector('#project-tools-menu').hidden`);
    assert.equal(await evaluate(`document.activeElement.id`), 'project-tools');
    await refreshWithName(sampleManifest.name);
    assert.equal(await evaluate(`document.querySelector('#project-tools-menu').hidden`), true);
    assert.equal(await evaluate(`document.activeElement.id`), 'project-tools', 'the closed menu trigger keeps focus through a project refresh');
    await openMenu();
    await evaluate(`document.querySelector('#export-source').click()`);
    await until(`document.querySelector('#job-progress').open`);
    await until(`document.querySelector('#job-progress-title').textContent === 'Source exported'`);
    assert.equal(await evaluate(`(() => { const close = document.querySelector('#job-progress-close'); return close.checkVisibility() && close.classList.contains('primary'); })()`), true, 'success ends with a primary Close');
    assert.equal(f.opened.length, 1);
    assert.ok(await evaluate(`document.querySelector('#job-progress-output').textContent.includes('source export:')`));
    if (process.env.XRB_SOURCE_PROOF) {
      const picture = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SOURCE_PROOF, Buffer.from(picture.data, 'base64'));
    }
  });
});

/** The exported ZIP's files and the settings its page declares. */
async function unpacked(root: string, zip: string, name: string) {
  const out = path.join(root, 'unpacked', name); await fs.mkdir(out, { recursive: true });
  execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe'), ['-x', '-f', zip, '-C', out], { windowsHide: true });
  const files = (await fs.readdir(out, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => path.relative(out, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
  const html = await fs.readFile(path.join(out, files.find(file => /(^|\/)index\.html$/.test(file))!), 'utf8'), page: Record<string, any> = {};
  for (const script of html.matchAll(/<!--app-(?:hand-policy|controller-mapping)--><script>([\s\S]*?)<\/script>/g)) vm.runInNewContext(script[1], page);
  return { files, html, page: JSON.parse(JSON.stringify(page)) };
}

test('the admitted Headset settings are in the exported source, with simple rays and without publication, signing or native files', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), client = runSettingsClient(f.server.url), panel = f.server.panel as any, file = path.join(f.workspace, 'projects/unsorted/sample/app.json');
  const touched: string[] = [];
  panel.packagers = { found: [{ dir: f.workspace, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' }, packager: { name: 'headset', label: 'Headset', target: 'webxr', content: 'published', identityFields: [], validate: () => [],
    setupStatus: async () => { touched.push('setup'); return { state: 'setup-required' }; }, prepareBuild: async () => { touched.push('signing'); }, build: async () => { touched.push('build'); return {}; } } }], problems: [] };
  panel.publishers = { found: [], problems: [] };
  await f.put('projects/unsorted/sample/app.json', JSON.stringify({ name: 'Source sample', kind: 'app', entry: 'dist', inputs: ['mouse'], target: 'webxr', platform: 'headset', plugins: { headset: { embed: 'true' } } }));
  await client.platform('sample', 'headset'); const before = await fs.readFile(file), index = await fs.readFile(path.join(path.dirname(file), 'index.html'));
  let round = 0;
  for (const [controllerModels, declared] of [['realistic', 'simple'], ['simple', 'simple'], ['off', 'off']]) {
    await client.choose('sample', { general: { inputs: ['hand', 'controller'], handRay: true, controllerModels } });
    const reply = await client.act('sample', 'export-source'); assert.equal(reply.status, 202, JSON.stringify(reply.json));
    const job: any = await f.server.panel.jobs.wait(f.server.panel.jobs.get(reply.json.id)!); assert.equal(job.state, 'done', job.error ?? '');
    const made = await unpacked(f.root, job.result.zip, String(++round));
    assert.deepEqual(made.page.__APP_XR_INPUTS__, { hands: true, controllers: true, handRay: true, controllerModels: declared, mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } }, controllerModels);
    assert.equal(made.page.__APP_HAND_POLICY__, 'webxr'); assert.ok(made.page.__APP_CONTROLLER_MAPPING__, 'the app\'s own mapping goes along');
    assert.deepEqual(made.files.filter(name => /native\/|config\.json$|\.glb$|app-debug|portable-run|active-run-slot|run-local|presets\.json|signing|keystore/.test(name)), []);
    assert.doesNotMatch(made.html, /receipt|presetId|slot:/); assert.equal(made.html.includes(f.workspace), false);
  }
  assert.deepEqual(touched, [], 'no packager, signing or setup takes part'); assert.deepEqual(await fs.readFile(file), before); assert.deepEqual(await fs.readFile(path.join(path.dirname(file), 'index.html')), index);
});

// Source-export contract: the ZIP uses what the Run surface shows at the time of the press.
test('project tools export the admitted settings the page shows, once its own last edit is saved', { skip: !process.env.XRB_TEST_BROWSER || process.platform !== 'win32', timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t, { browser: true }), bodies: unknown[] = [], exportSource = f.server.panel.sourceExport.bind(f.server.panel), client = runSettingsClient(f.server.url);
  f.server.panel.sourceExport = async (p, body) => { bodies.push(structuredClone(body)); return exportSource(p, body); };
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await navigate(f.server.url, `!!document.querySelector('#project-tools') && !!document.querySelector('[data-run-param="fullscreen"]')`);
    await evaluate(`(document.querySelector('[data-run-param="fullscreen"]')).click(); document.querySelector('#project-tools').click(); document.querySelector('#export-source').click()`);
    await until(`document.querySelector('#job-progress-title')?.textContent === 'Source exported'`);
  });
  const { receipt, values } = await client.buildView('sample');
  assert.equal(values.general?.fullscreen, true, 'the last edit was saved');
  assert.deepEqual(bodies, [{ receipt }], 'Export sends the receipt of what was just saved, and nothing else');
});

// Intent: the owner asked that a running export's dialog be titled Exporting, and that the status bar show Exporting with
// a spinner, as it shows Rebuilding and Updating, so a person who closes the dialog still sees the export at work.
test('a running source export is titled Exporting and shows Exporting in the status bar after its dialog closes', { skip: !process.env.XRB_TEST_BROWSER || process.platform !== 'win32', timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t, { browser: true }), gate = Promise.withResolvers<void>();
  // The export's own work waits for the test, so its running state stays to be read; the page and the job feed are real.
  f.server.panel.sourceExport = async p => f.server.panel.jobs.start('source-export', p.id, 'export source: Source sample', () => gate.promise);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    // The bar's working label: its text and whether its spinner is there; empty while hidden.
    const working = `(() => { const l = document.querySelector('[data-status-working]'); return l && !l.hidden ? [l.textContent.trim(), !!l.querySelector('.ds-status-reloading-spinner')] : []; })()`;
    await navigate(f.server.url, `!!document.querySelector('#project-tools') && !!document.querySelector('[data-status-working]')`);
    assert.deepEqual(await evaluate(working), [], 'no label before the export');
    await evaluate(`document.querySelector('#project-tools').click(); document.querySelector('#export-source').click()`);
    await until(`document.querySelector('#job-progress').open && document.querySelector('#job-progress-status-icon').dataset.state === 'running'`);
    assert.equal(await evaluate(`document.querySelector('#job-progress-title').textContent`), 'Exporting');
    await evaluate(`document.querySelector('#job-progress-x').click()`);
    await until(`!document.querySelector('#job-progress').open`);
    await until(`${working}.length > 0`);
    assert.deepEqual(await evaluate(working), ['Exporting', true], 'the closed dialog leaves Exporting and its spinner in the bar');
    gate.resolve();
    await until(`${working}.length === 0`);
  });
});
