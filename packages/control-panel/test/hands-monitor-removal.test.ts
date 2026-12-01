import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const repo = path.resolve(import.meta.dirname, '../../..');
test('Hands no longer mounts resolution preferences or monitor overlay code', async () => {
  const page = await fs.readFile(path.join(repo, 'packages/control-panel/ui/hands.js'), 'utf8');
  const view = await fs.readFile(path.join(repo, 'packages/control-panel/ui/hands-view.js'), 'utf8');
  const css = await fs.readFile(path.join(repo, 'packages/control-panel/ui/hands.css'), 'utf8');
  assert.doesNotMatch(page, /mountResolution|PIXEL_MM|RESOLUTIONS|setMonitor|xrb\.hands\.(?:resolution|customResolution)/);
  assert.doesNotMatch(view, /setMonitor|monitorSize|monitorShown/);
  assert.doesNotMatch(css, /hands-custom-resolution|hands-xyz--two/);
  assert.match(view, /camera\.position\.set\(0, \.02, \.72\); controls\.target\.set\(0, 0, \.04\)/);
});

test('Hands ignores old resolution preferences, preserves saved files and keeps the remaining View controls', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: 60000,
}, async () => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'hands-monitor-'));
  const file = path.join(workspace, 'config/hands/profile.json');
  const saved = JSON.stringify({ version: 1, scope: path.resolve(workspace), provider: null, sizeFactor: 1.2,
    monitor: { resolution: 'custom', width: 1920, height: 1080 }, future: { retained: true } });
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, saved);
  const panel = createServer({ repo, workspace, port: await freePort() });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        window.pageErrors=[];addEventListener('error',e=>pageErrors.push(e.message));
        addEventListener('unhandledrejection',e=>pageErrors.push(String(e.reason)));
        if(!localStorage.getItem('xrb.hands.resolution')){
          localStorage.setItem('xrb.hands.resolution','custom');
          localStorage.setItem('xrb.hands.customResolution','[1920,1080]');
        }` });
      const ready = `document.body?.dataset.handsView==='ready' && !!document.querySelector('[data-field="sizeFactor"]')`;
      for (const custom of ['[1920,1080]', '{old-invalid-json']) {
        await navigate(`${panel.url}hands/`, ready);
        await evaluate(`import('/hands.js').then(module=>{window.page=module})`);
        for (let i = 0; i < 30 && !await evaluate(`!!page.handsPage.view.profile`); i++) await sleep(50);
        assert.equal(await evaluate(`page.handsPage.view.profile.sizeFactor`), 1.2, 'saved adjustments still load');
        assert.equal(await evaluate(`typeof page.handsPage.view.setMonitor`), 'undefined');
        assert.equal(await evaluate(`document.querySelector('#hands-resolution, #hands-custom-resolution')`), null);
        await evaluate(`document.querySelector('[aria-label="View options"]').click()`);
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role="listbox"] [role="option"]')].map(n=>n.textContent)`), ['Grid', 'Axes', 'Object']);
        await evaluate(`document.querySelector('[aria-label="View options"]').click()`);
        // Unknown legacy flags are harmless, and do not prevent Object/Grid/Axes from working.
        await evaluate(`page.handsPage.view.setViewOptions(['grid','axes','monitor','object']);page.handsPage.view.resetView()`);
        assert.equal(await evaluate(`page.handsPage.view.testState.visible`), true);
        await evaluate(`page.handsPage.view.setViewOptions(['grid','axes'])`);
        assert.equal(await evaluate(`page.handsPage.view.testState.visible`), false);
        assert.equal(await evaluate(`document.querySelector('#hands-view-error').hidden`), true);
        assert.deepEqual(await evaluate(`pageErrors`), []);
        assert.equal(await fs.readFile(file, 'utf8'), saved, 'opening/toggling the viewer never rewrites saved settings');
        assert.equal(panel.panel.handSessions.busy, false);
        await evaluate(`localStorage.setItem('xrb.hands.customResolution',${JSON.stringify(custom)})`);
      }
      // Reload the malformed legacy value as well: it is ignored, not parsed or migrated.
      await navigate(`${panel.url}hands/`, ready);
      assert.deepEqual(await evaluate(`pageErrors`), []);
      assert.equal(await evaluate(`localStorage.getItem('xrb.hands.customResolution')`), '{old-invalid-json');
      assert.equal(await fs.readFile(file, 'utf8'), saved);
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
});
