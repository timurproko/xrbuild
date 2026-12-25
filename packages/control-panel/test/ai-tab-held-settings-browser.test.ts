import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true as const }, identityFields: [], validate: () => [], build: async () => { throw new Error('fixture: no build'); } };

// Where the platform has no run entry yet (a Headset app before the plugin list answers) no Runtime section draws, and the
// person's saved Runtime tab must survive the wait. The AI tab sits in the App card, so it never joins the Runtime tabs.
test('a Headset app whose plugin list is pending keeps its saved Runtime tab, and AI never joins the Runtime tabs', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager as any, run: HEADSET_DECLARATION }], problems: [] };
  const p = await f.get();
  const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, target: 'webxr', platform: 'headset' }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.appSettingsTab', 'controllers'); localStorage.setItem('panel.appSettingsCollapsed', '1');
      const realFetch = window.fetch;
      window.fetch = async (input, options) => {
        const response = await realFetch(input, options);
        if (new URL(input, location.href).pathname === '/api/plugins' && !window.releasePlugins) await new Promise(resolve => { window.releasePlugins = resolve; });
        return response;
      };
    ` });
    const until = async (expr: string, message: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const tabs = `[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.dataset.tab)`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await until(`!!window.releasePlugins`, 'the plugin list read is held');
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await sleep(1500);
    const savedTab = `localStorage.getItem('panel.appSettingsTab')`;
    assert.deepEqual(await evaluate(`({ tabs: ${tabs}, saved: ${savedTab} })`), { tabs: [], saved: 'controllers' }, 'the held plugin list draws no Runtime tab and keeps the saved one');
    await evaluate(`window.releasePlugins()`);
    await until(`${tabs}.includes('controllers') && !!document.querySelector('#app-section-ai')`, 'the platform sections and the App card\'s AI tab appear');
    assert.deepEqual(await evaluate(`({ tabs: ${tabs}, saved: ${savedTab} })`), { tabs: ['general', 'controllers'], saved: 'controllers' });
  });
});
