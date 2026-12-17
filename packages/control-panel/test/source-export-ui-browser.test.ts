import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { JobRunner } from '../src/jobs.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withReceipt } from './run-settings.client.ts';

async function fixture(t: { after(fn: () => Promise<void>): void }) {
  const root = await temporaryDirectory(t, { prefix: 'source-ui' }), workspace = path.join(root, 'workspace'), core = path.join(root, 'core');
  await fs.mkdir(core);
  const put = async (name: string, text: string) => { const file = path.join(workspace, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); };
  await put('package.json', JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  await put('projects/unsorted/sample/app.json', JSON.stringify({ name: 'Source sample', kind: 'app', entry: 'dist', inputs: ['mouse'] }));
  await put('projects/unsorted/sample/package.json', JSON.stringify({ name: 'sample', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  await put('projects/unsorted/sample/index.html', '<html><head></head><body>Source sample</body></html>');
  await put('projects/unsorted/sample/runtime/package.json', JSON.stringify({ name: '@app/runtime', version: '1.0.0' }));
  await put('projects/unsorted/sample/runtime/src/index.js', 'export const ready = true;');
  await put('pnpm-lock.yaml', `lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  projects/unsorted/sample:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  projects/unsorted/sample/runtime: {}\n`);
  const server = createServer({ repo: core, workspace, port: await freePort() });
  const opened: string[] = []; server.panel.openInShell = target => { opened.push(target); };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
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

test('gear menu preserves JSON, keyboard dismissal and source export progress', { skip: !process.env.XRB_TEST_BROWSER || process.platform !== 'win32', timeout: 60000 }, async t => {
  const f = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await navigate(f.server.url, `!!document.querySelector('#project-tools')`);
    await evaluate(`document.querySelector('#project-tools').click()`);
    assert.equal(await evaluate(`document.querySelector('#project-tools').getAttribute('aria-expanded')`), 'true');
    assert.equal(await evaluate(`document.querySelector('#project-tools-menu').hidden`), false);
    for (let i = 0; i < 100 && !f.server.hub.size; i++) await sleep(20);
    assert.ok(f.server.hub.size);
    await evaluate(`window.previousToolsButton=document.querySelector('#project-tools')`);
    f.server.hub.send('projects-changed', {});
    await until(`document.querySelector('#project-tools') !== window.previousToolsButton`);
    assert.equal(await evaluate(`document.querySelector('#project-tools').getAttribute('aria-expanded')`), 'true');
    assert.equal(await evaluate(`document.querySelector('#project-tools-menu').hidden`), false);
    assert.equal(await evaluate(`document.activeElement.id`), 'export-source');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#project-tools-menu [role="menuitem"]')).map(el=>el.textContent)`), ['Export ZIP…', 'Open JSON…']);
    assert.ok(await evaluate(`document.querySelector('#open-manifest').href.endsWith('/projects/unsorted/sample/app.json')`));
    await evaluate(`document.querySelector('#export-source').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await until(`document.querySelector('#project-tools-menu').hidden`);
    assert.equal(await evaluate(`document.activeElement.id`), 'project-tools');
    await evaluate(`window.dismissedToolsButton=document.querySelector('#project-tools')`);
    f.server.hub.send('projects-changed', {});
    await until(`document.querySelector('#project-tools') !== window.dismissedToolsButton`);
    assert.equal(await evaluate(`document.activeElement.id`), 'project-tools','closed-menu trigger focus survives asynchronous project refresh');
    await evaluate(`document.querySelector('#project-tools').click()`);
    if (process.env.XRB_SOURCE_PROOF) {
      const picture = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SOURCE_PROOF, Buffer.from(picture.data, 'base64'));
    }
    await evaluate(`document.querySelector('#export-source').click()`);
    await until(`document.querySelector('#job-progress').open`);
    await until(`document.querySelector('#job-progress-title').textContent === 'Source exported'`);
    assert.equal(await evaluate(`(() => { const close = document.querySelector('#job-progress-close'); return close.checkVisibility() && close.classList.contains('primary'); })()`), true, 'success ends with a primary Close');
    assert.equal(f.opened.length, 1);
    assert.ok(await evaluate(`document.querySelector('#job-progress-output').textContent.includes('source export:')`));
  });
});
