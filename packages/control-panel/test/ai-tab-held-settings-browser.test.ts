import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true as const }, identityFields: [], validate: () => [], build: async () => { throw new Error('fixture: no build'); } };

// A tab a person saved must survive the wait for the plugin list, and the AI tab is an App card tab, never a Runtime one. Where
// the platform has no run entry yet (a Headset app before the plugin list answers) the App card already draws its library
// section: an AI tab that waited for the entry would lose the tab selection to it, and the saved AI tab with it.
test('a Headset app whose plugin list is pending keeps the App card\'s saved AI tab, and the Runtime card gets no AI tab', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager as any, run: HEADSET_DECLARATION }], problems: [] };
  const p = await f.get();
  const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, target: 'webxr', platform: 'headset' }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.applicationTab', 'ai'); localStorage.setItem('panel.applicationCollapsed', '1'); localStorage.setItem('panel.appSettingsCollapsed', '1');
      const realFetch = window.fetch;
      window.fetch = async (input, options) => {
        const response = await realFetch(input, options);
        if (new URL(input, location.href).pathname === '/api/plugins' && !window.releasePlugins) await new Promise(resolve => { window.releasePlugins = resolve; });
        return response;
      };
    ` });
    const until = async (expr: string, message: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const tabs = (strip: string) => `[...document.querySelectorAll('.${strip} [role="tab"]')].map(t => t.dataset.tab)`;
    const seen = `({ runtime: ${tabs('settings-section-tabs')}, app: ${tabs('app-section-tabs')}, shown: [...document.querySelectorAll('#app-sections > section:not([hidden])')].map(s => s.dataset.appSection), saved: localStorage.getItem('panel.applicationTab') })`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await until(`!!window.releasePlugins`, 'the plugin list read is held');
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('#app-section-ai[data-ai-section]:not([hidden])')`, 'the AI tab draws while the plugin list is held');
    assert.deepEqual(await evaluate(seen), { runtime: [], app: ['library-bundled-ui-kit', 'ai'], shown: ['ai'], saved: 'ai' }, 'the held plugin list leaves the saved AI tab selected and the Runtime card without tabs');
    await evaluate(`window.releasePlugins()`);
    await until(`${tabs('settings-section-tabs')}.includes('controllers')`, 'the platform sections appear');
    assert.deepEqual(await evaluate(seen), { runtime: ['general', 'hands', 'render', 'controllers'], app: ['library-bundled-ui-kit', 'ai'], shown: ['ai'], saved: 'ai' });
  });
});
