import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const freePort = async () => {
  const probe = http.createServer(); await new Promise<void>(r => probe.listen(0, '127.0.0.1', r));
  const port = (probe.address() as { port: number }).port; await new Promise<void>(r => probe.close(() => r()));
  return port;
};

// Publish to Localhost on a fresh workspace, with the bundled publisher and no certificate: the job dialog ends with the
// version that is live and its http://127.0.0.1 address, the Publish tab's Live list links to it, and the published page is a
// secure context where what the runtime uses works: a WebXR session request and crypto.subtle.
test('Publish to Localhost works on a fresh workspace over loopback http, and the published app is a secure context', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'local-publish' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'local-test', id: '77777777-7777-4777-8777-777777777777', slug: 'sample' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<!doctype html><title>Sample</title><p id="app">Sample app</p>');
  // The Localhost port, on a free one; nothing else in the publisher's config folder (no certificate, no key).
  const localPort = await freePort(), config = path.join(workspace, 'config/plugins/publisher-webxr');
  await fs.mkdir(config, { recursive: true });
  const defaults = Object.fromEntries(JSON.parse(await fs.readFile(path.join(root, 'embedded/plugins/publisher-webxr/xrb-plugin.json'), 'utf8')).config.map((f: { key: string; default: unknown }) => [f.key, f.default]));
  await fs.writeFile(path.join(config, 'config.json'), JSON.stringify({ ...defaults, localPort }));
  // Production on too, unconfigured, so there is another publisher to switch to.
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: [], settings: { 'publisher-webxr': { production: true } }, panelSettings: {} }));
  const port = await freePort();
  const startPanel = async () => {
    const panel = createServer({ repo: root, workspace, port });
    onTeardown(t, () => panel.close());
    panel.panel.awaitPublicationStatus = true;
    await panel.panel.loadPublishers();
    // The browser build is not what this checks: the built output is the fixture's dist.
    (panel.panel as any).ensureBrowserBuild = async () => {}; (panel.panel as any).rebuildBrowserOutput = async () => {};
    (panel.panel as any).publicationApp = async () => path.join(project, 'dist');
    await new Promise<void>((resolve, reject) => {
      panel.server.once('error', reject);
      panel.server.listen(port, '127.0.0.1', () => { panel.server.removeListener('error', reject); resolve(); });
    });
    return panel;
  };
  const panel = await startPanel();
  const localPublisher = panel.panel.publishers.found.find(f => f.publisher.name === 'local-test')?.publisher;
  assert.ok(localPublisher, `the Localhost publisher loads: ${panel.panel.publishers.problems.join('; ')}`);
  assert.match(localPublisher.origin, /^http:\/\/127\.0\.0\.1:\d+$/, 'with no certificate it serves http on loopback');
    const live = `http://127.0.0.1:${localPort}/apps/sample/`;
    await withBrowser(async ({ evaluate, navigate }) => {
      const until = async (condition: string | (() => Promise<boolean>), message: string) => {
        for (let i = 0; i < 300; i++) {
          if (await (typeof condition === 'string' ? evaluate(condition) : condition())) return;
          await sleep(100);
        }
        assert.fail(`${message}: ${await evaluate(`document.querySelector('#job-progress')?.innerText ?? ''`)}`);
      };
      await navigate(panel.url, `!!document.querySelector('[data-id="sample"]') && !document.body.classList.contains('workspace-pending')`);
      await evaluate(`localStorage.setItem('panel.progressAutoclose', '0')`);
      await evaluate(`document.querySelector('[data-id="sample"]').click()`);
      await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true'`, 'the sample app is selected');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`, 'Publish is offered with no certificate');
      await evaluate(`document.querySelector('#act-publish').click()`);
      await until(`document.querySelector('#ask')?.open`, 'Publish asks about the version');
      assert.equal(await evaluate(`document.querySelector('#ask-message').textContent`), `Sample will be built from your current source at
${live}`, 'the question ends in the loopback address on its own line, with no full stop');
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`document.querySelector('#job-progress').open && document.querySelector('#job-progress-title').textContent.includes('Published')`, 'the publish ends published');
      assert.equal(await evaluate(`document.querySelector('#job-progress-message').textContent.trim()`), `Version 0.1.0 is live at ${live}`, 'no full stop after the address');
      await evaluate(`document.querySelector('#job-progress-close').click()`);
      await until(`[...document.querySelectorAll('#detail a[href]')].some(a => a.href === ${JSON.stringify(live)})`, 'the Publish tab links to the live address');
      // The Publish tab's Live list holds the address: a new-tab link with a tooltip, and the only way to open the app.
      assert.deepEqual(await evaluate(`(a => a && [a.href, a.target, !!a.dataset.tooltip, a.tabIndex])(document.querySelector('#publication-live-list .publication-live-link'))`), [live, '_blank', true, 0], 'the Live list opens the live app in a new tab');
      assert.equal(await evaluate(`[...document.querySelectorAll('a[href^="http://127.0.0.1:${localPort}"]')].some(a => !a.closest('#publication-live-list'))`), false, 'the header shows no address');
      assert.equal(await evaluate(`!!document.querySelector('#open-live')`), false, 'no separate open icon');
      const firstLive = await fetch(live);
      assert.equal(firstLive.status, 200);
      const releasedHtml = await firstLive.text();
      assert.match(releasedHtml, /<meta name="app-version" content="0\.1\.0">/);
      assert.ok(releasedHtml.includes('<title>Sample</title><p id="app">Sample app</p>'), 'publication carries the sample content');

      // Closing only the publisher leaves the old panel's status cache able to show Live before anything is listening.
      await navigate('about:blank', `location.href === 'about:blank'`);
      await panel.close();
      const restarted = await startPanel();
      await navigate(restarted.url, `!!document.querySelector('[data-id="sample"]')`);
      await evaluate(`document.querySelector('[data-id="sample"]').click()`);
      await until(`!!document.querySelector('[data-surface="publish"]:not(:disabled)')`, 'the selected app offers Publish');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      const settled = `!document.querySelector('#detail [aria-busy="true"], .project-actions .xrb-busy-after')`;
      await until(`!!document.querySelector('#act-update:not(:disabled)') && ${settled}`, 'after a restart and a reload Publish is enabled and nothing is shown busy');
      assert.equal(await evaluate(`!!document.querySelector('[data-publication-status]') || /Publication failed|Not served/.test(document.querySelector('#detail').textContent)`), false, 'no failure box');
      assert.equal(await evaluate(`document.querySelector('#publication-live-list .publication-live-link')?.href`), live, 'the Live list links to the live app');
      const restored = await fetch(live);
      assert.equal(restored.status, 200);
      assert.equal(await restored.text(), releasedHtml, 'the same published version is served again');

      // Switching to another publisher and back shows no failure from anything earlier.
      const publisher = `document.querySelector('#build-settings [name="publication.publisher"]')`;
      const trigger = `${publisher}?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
      const choosePublisher = async (name: string, label: string) => {
        await until(`${trigger}?.matches(':enabled')`, 'the Publisher control accepts a choice');
        // Choose from the open list in the same turn; a publication-status redraw can replace the form between calls.
        assert.equal(await evaluate(`(() => {
          ${trigger}.click();
          const option = [...document.querySelectorAll('.dropdown-list [role="option"]:enabled')]
            .find(option => option.textContent === ${JSON.stringify(label)});
          option?.click();
          return !!option;
        })()`), true, `${label} is offered`);
        await until(async () => {
          const manifest = JSON.parse(await fs.readFile(path.join(project, 'xrb-project.json'), 'utf8'));
          return manifest.publication.publisher === name;
        }, `${name} is saved`);
        await until(`${publisher}?.value === ${JSON.stringify(name)} && ${settled}`, `${name} is chosen and finishes checking`);
      };
      await choosePublisher('production-web', 'Production (not configured)');
      assert.equal(await evaluate(`/Publication failed/.test(document.querySelector('#detail').textContent)`), false, 'the other publisher shows no failure');
      await choosePublisher('local-test', '127.0.0.1');
      await until(`!!document.querySelector('#act-update:not(:disabled)')`, 'back on Localhost Publish is enabled');
      assert.equal(await evaluate(`!!document.querySelector('[data-publication-status]') || /Publication failed/.test(document.querySelector('#detail').textContent)`), false, 'and no failure box');

      // The published app, as the browser opens it.
      await navigate(live, `document.querySelector('#app')?.textContent === 'Sample app'`);
      const page = await evaluate(`(async () => {
        const session = navigator.xr ? await navigator.xr.requestSession('inline').then(s => { void s.end(); return 'granted'; }, e => e.name + ': ' + e.message) : 'no navigator.xr';
        const digest = crypto.subtle ? (await crypto.subtle.digest('SHA-256', new TextEncoder().encode('x'))).byteLength : 0;
        return { secure: isSecureContext, origin: location.origin, session, digest };
      })()`) as { secure: boolean; origin: string; session: string; digest: number };
      assert.deepEqual(page, { secure: true, origin: `http://127.0.0.1:${localPort}`, session: 'granted', digest: 32 }, 'loopback http is a secure context: WebXR and crypto.subtle work');
    });
});
