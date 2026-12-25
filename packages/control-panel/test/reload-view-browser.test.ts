import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { APP_RUNTIME_SOURCE, copyAppRuntime } from '../src/app-runtime.ts';
import { PANEL_DIR, REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };
const label = `document.querySelector('[data-status-reloading]')`;

test('requested reload retains Apps until startup data is ready, or shows loading without a snapshot', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'apps-reload' });
  const local = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), uiDir = path.join(root, 'ui');
  const index = path.join(uiDir, 'pages/index.html');
  await fs.cp(path.join(PANEL_DIR, 'ui'), uiDir, { recursive: true });
  const runtime = path.join(repo, APP_RUNTIME_SOURCE);
  await fs.mkdir(path.dirname(runtime), { recursive: true });
  await copyAppRuntime(REPO, root, runtime);
  await fs.cp(path.join(REPO, 'embedded/projects/core/ui-kit'), path.join(repo, 'embedded/projects/core/ui-kit'), { recursive: true });
  const port = await freePort(), url = `http://127.0.0.1:${port}/`;
  const panel = createHandoffSupervisor({ port, repo, workspace, projects: workspace, uiDir });
  onTeardown(t, () => panel.close());
  await panel.start();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const proof = process.env.XRB_PROOF_DIR;
    if (proof) {
      await fs.mkdir(proof, { recursive: true });
      await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    }
    const capture = async (name: string) => {
      if (!proof) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(proof, name), Buffer.from(data, 'base64'));
    };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      if (!sessionStorage.getItem('panel.restartHandoff')) return;
      window.replacement = true;
      const fetchProjects = window.fetch;
      const gate = new Promise(resolve => { window.releaseProjects = resolve; });
      window.fetch = (...args) => {
        const response = fetchProjects(...args);
        if (new URL(args[0], location.href).pathname !== '/api/projects') return response;
        return response.then(result => { window.projectsHeld = true; return gate.then(() => result); });
      };
      window.reloadFrame = new Promise(resolve => addEventListener('pagereveal', ({ viewTransition }) => {
        if (!viewTransition) return resolve('no snapshot');
        viewTransition.ready.then(() => resolve('ready'), error => resolve(String(error)));
      }, { once: true }));
    })();` });
    await navigate(url, `!!document.xrbUiRevision && !!document.xrbStatusBar && document.querySelector('#projects').innerText.includes('UI Kit')`);
    const historySize = await evaluate('history.length');
    const waitFor = async (condition: string) => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        try { if (await evaluate(condition)) return; }
        catch (error) { if (!String(error).includes('Execution context was destroyed')) throw error; }
        await sleep(30);
      }
      assert.fail(`Apps did not reach: ${condition}`);
    };
    // Apps can show its projects before Windows display discovery finishes writing in the fixture's scratch folder.
    const waitForStartup = () => waitFor(`document.body.hasAttribute('data-panel-loaded')`);
    const restart = async () => {
      const switched = once(panel.events, 'switched', { signal: AbortSignal.timeout(12000) });
      await evaluate(`document.xrbStatusBar.set('restart', { needed: true, reason: 'Panel files changed' });
        document.querySelector('[data-status-menu="more"]').click();
        document.querySelector('[data-status-item="restart"]').click()`);
      await switched;
    };
    await waitForStartup();
    await evaluate('window.initialApps = true');
    await restart();
    await waitFor(`window.replacement || (!!document.xrbPanelRefresh && ${label}.hidden)`);
    assert.equal(await evaluate('window.initialApps'), true, 'unchanged UI keeps the same document');
    // The restart label clears before the resumed panel's background reads settle.
    await evaluate('document.xrbPanelRefresh.then(() => true)');

    const html = await fs.readFile(index, 'utf8');
    await fs.writeFile(index, html.replace('aria-label="Projects"', 'aria-label="Available projects"'));
    await restart();
    await waitFor(`window.replacement && window.projectsHeld && !!${label}`);
    assert.equal(await evaluate('window.reloadFrame'), 'ready', 'Chrome must finish rendering the retained Apps frame');
    const frame = await evaluate(`(() => {
      const root = document.documentElement;
      const old = getComputedStyle(root, '::view-transition-old(root)');
      const next = getComputedStyle(root, '::view-transition-new(root)');
      return { active: root.matches(':active-view-transition'), oldVisible: old.opacity === '1' && parseFloat(old.width) > 0,
        hidesNew: next.opacity === '0', label: ${label}.textContent.trim(), bodyPending: document.querySelector('#dashboard').inert };
    })()`);
    assert.deepEqual(frame, { active: true, oldVisible: true, hidesNew: true, label: 'Reloading', bodyPending: true });
    await capture('status-reloading.png');
    await evaluate('releaseProjects()');
    await waitFor(`document.querySelector('#projects').innerText.includes('UI Kit') && ${label}.hidden && !document.documentElement.matches(':active-view-transition')`);
    assert.equal(await evaluate(`document.querySelector('#projects').ariaLabel`), 'Available projects');
    await waitForStartup();
    await capture('status-ready.png');
    t.diagnostic('Chrome held the outgoing Apps frame and Reloading status while projects were pending, then revealed Available projects.');

    await evaluate('window.previousApps = true');
    // Opt the incoming document out in CSS so Chrome exercises the no-snapshot path without a transition to cancel.
    await fs.writeFile(index, html.replace('</head>', '<style>@view-transition { navigation: none; }</style></head>'));
    await restart();
    await waitFor(`!window.previousApps && window.projectsHeld && !!${label}`);
    assert.equal(await evaluate('window.reloadFrame'), 'no snapshot');
    assert.equal(await evaluate(`document.documentElement.matches(':active-view-transition')`), false);
    // The reload shows the standard loading card, the same one a page shows while it loads, from its first paint.
    assert.deepEqual(await evaluate(`(() => { const card = document.querySelector('[data-page-loading]'), r = card.getBoundingClientRect(); return { title: card.querySelector('h3').textContent, line: card.querySelector('p').textContent, shown: getComputedStyle(card).display !== 'none' && r.width > 0 && r.height > 0 }; })()`), { title: 'Loading', line: 'The page will show when it is ready.', shown: true });
    await evaluate('releaseProjects()');
    await waitFor(`document.querySelector('#projects').innerText.includes('UI Kit') && ${label}.hidden`);
    assert.equal(await evaluate('location.href'), url);
    assert.equal(await evaluate('history.length'), historySize, 'reloads replace this history entry');
    await waitForStartup();
    t.diagnostic('With no snapshot, Chrome showed loading feedback, then revealed Apps at the same address and history entry.');
  });
});
