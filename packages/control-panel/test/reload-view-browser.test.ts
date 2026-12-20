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

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 };
const label = `document.querySelector('[data-status-reloading]')`;

test('requested reload continuity keeps Apps visible until replacement data arrives', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'apps-reload' });
  const local = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), uiDir = path.join(root, 'ui');
  const index = path.join(uiDir, 'index.html');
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
      addEventListener('pagereveal', ({ viewTransition }) => {
        window.reloadTransition = viewTransition;
        window.reloadFrameReady = viewTransition?.ready.then(() => null, error => String(error));
      }, { once: true });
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
    // Finish inventory reads before replacing or closing a document; PowerShell can still be writing in scratch.
    const waitForStartup = () => waitFor(`document.body.hasAttribute('data-panel-loaded')`);
    const restart = async () => {
      const switched = once(panel.events, 'switched', { signal: AbortSignal.timeout(12000) });
      await evaluate(`document.xrbStatusBar.set('restart', { needed: true, reason: 'Panel files changed' });
        document.querySelector('[data-status-item="restart"]').click()`);
      await switched;
    };
    await waitForStartup();
    await evaluate('window.initialApps = true');
    await restart();
    await waitFor(`window.replacement || (!!document.xrbPanelRefresh && ${label}.hidden)`);
    assert.equal(await evaluate('window.initialApps'), true, 'unchanged UI keeps the same document');
    // The label clears before the resumed panel's background reads, including Windows display discovery, finish.
    await evaluate('document.xrbPanelRefresh.then(() => true)');

    const html = await fs.readFile(index, 'utf8');
    await fs.writeFile(index, html.replace('aria-label="Projects"', 'aria-label="Available projects"'));
    await restart();
    // A held project response can arrive before Chrome captures and displays the outgoing frame.
    await waitFor(`window.replacement && window.projectsHeld && !!${label} && 'reloadTransition' in window`);
    assert.equal(await evaluate(`window.reloadFrameReady ?? 'Chrome did not start a document transition'`), null,
      'Chrome readies the outgoing frame while the replacement is still loading');
    const frame = await evaluate(`(() => {
      const root = document.documentElement;
      const old = getComputedStyle(root, '::view-transition-old(root)');
      const next = getComputedStyle(root, '::view-transition-new(root)');
      return { active: root.matches(':active-view-transition'), oldVisible: old.opacity === '1' && parseFloat(old.width) > 0,
        hidesNew: next.opacity === '0', label: ${label}.textContent.trim(), bodyPending: document.querySelector('#dashboard').inert };
    })()`);
    assert.deepEqual(frame, { active: true, oldVisible: true, hidesNew: true, label: 'Reloading...', bodyPending: true });
    await evaluate('releaseProjects()');
    await waitFor(`document.querySelector('#projects').innerText.includes('UI Kit') && ${label}.hidden && !document.documentElement.matches(':active-view-transition')`);
    assert.equal(await evaluate(`document.querySelector('#projects').ariaLabel`), 'Available projects');
    await waitForStartup();

    await evaluate('window.previousApps = true');
    await fs.writeFile(index, html);
    await restart();
    await waitFor(`!window.previousApps && window.projectsHeld && !!window.reloadTransition`);
    await evaluate(`reloadTransition.skipTransition()`);
    await waitFor(`!document.documentElement.matches(':active-view-transition')`);
    assert.equal(await evaluate(`getComputedStyle(document.body, '::after').content`), '"The updated page is loading."');
    await evaluate('releaseProjects()');
    await waitFor(`document.querySelector('#projects').innerText.includes('UI Kit') && ${label}.hidden`);
    assert.equal(await evaluate('location.href'), url);
    assert.equal(await evaluate('history.length'), historySize, 'reloads replace this history entry');
    await waitForStartup();
  });
});
