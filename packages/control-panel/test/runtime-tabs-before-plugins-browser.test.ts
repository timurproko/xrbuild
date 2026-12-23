import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Reported bug: with Station on Build, a reload or a panel restart showed the Runtime card with Hands and Render (and
// Debug) until the plugin list arrived, then dropped them to Runtime and Mouse. Station pairs with Browser on Run, and a
// preset whose hands run only natively has no Hands there, so Runtime and Mouse are the card's tabs from the first frame:
// while the plugin list is still on its way, and when the restarting panel refuses to read it.
test('the Runtime card keeps its tabs while the plugin list is still loading or refused', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // The preset's hands run natively and not in the browser. `plugins` in localStorage holds the next reads: `hold` keeps
    // them waiting until the test releases them, `refuse` answers as a restarting panel does.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      let release;
      const released = new Promise(resolve => { release = resolve; });
      window.__releasePlugins = () => release();
      window.fetch = async (url, options) => {
        if (!/\\/api\\/plugins$/.test(String(url)) || (options?.method ?? 'GET') !== 'GET') return realFetch(url, options);
        const mode = localStorage.getItem('plugins');
        if (mode === 'refuse') return new Response(JSON.stringify({ error: 'The panel is restarting.' }), { status: 503, headers: { 'content-type': 'application/json' } });
        if (mode === 'hold') await released;
        const body = await (await realFetch(url, options)).json();
        for (const preset of Object.values(body.handAvailability ?? {})) {
          preset.native = { available: true, provider: null, reason: '', mismatch: false };
          preset.webxr = { available: false, provider: null, reason: 'The chosen hand tracking does not run in the browser', mismatch: true };
        }
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      };
    ` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const tabs = () => evaluate(`(() => { const card = document.querySelector('#component-settings');
      return card && card.querySelector('.settings-section-tabs') ? [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.dataset.tab).join(',') : null; })()`) as Promise<string | null>;
    const station = `[...document.querySelectorAll('#settings .platform-options [aria-pressed="true"]')].map(b => b.dataset.choice).join(',') === 'host:station'`;
    const open = () => navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`, { loading: true });

    // A first visit reads the plugin list, and Station is chosen on Build.
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`localStorage.setItem('panel.surface', 'build')`);
    await open();
    await until(`document.body.dataset.panelLoaded !== undefined && !!document.querySelector('.platform-options [data-choice="host:station"]')`, 'Build offers Station');
    await evaluate(`document.querySelector('.platform-options [data-choice="host:station"]').click()`);
    await until(`${station} && document.body.dataset.panelLoaded !== undefined`, 'Station is chosen');
    // The press saves the Run slot (Browser) and then the build target; a reload before both land would undo it.
    const id = await evaluate(`document.querySelector('.proj.selected')?.dataset.id`) as string;
    let saved = '';
    for (let i = 0; i < 100 && (saved = `${(await client.view(id)).platform} ${(await f.get(id)).manifest.platform}`) !== 'browser station'; i++) await sleep(50);
    assert.equal(saved, 'browser station', 'Station on Build is saved with Browser as the Run slot');
    // The press redraws the card once its slot is saved.
    for (let i = 0; i < 100 && await tabs() !== 'general,mouse'; i++) await sleep(50);
    assert.equal(await tabs(), 'general,mouse', 'Station on Build: the Browser Run tabs with a native-only Hands preset');

    // Reload while the plugin list is on its way: the card draws the same tabs before and after it arrives.
    await evaluate(`localStorage.setItem('plugins', 'hold')`);
    await open();
    const whileLoading = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const shown = await tabs();
      if (shown !== null) whileLoading.add(shown);
      await sleep(50);
    }
    assert.equal(await evaluate(`document.body.dataset.panelLoaded`), undefined, 'the plugin list was still held while the card was read');
    assert.deepEqual([...whileLoading], ['general,mouse'], 'tabs drawn before the plugin list arrived');
    await evaluate(`localStorage.removeItem('plugins'); window.__releasePlugins()`);
    await until(`document.body.dataset.panelLoaded !== undefined`, 'the plugin list arrived');
    assert.equal(await tabs(), 'general,mouse', 'tabs after the plugin list arrived');

    // Reload while the restarting panel refuses the plugin list: the last known list keeps the same tabs.
    await evaluate(`localStorage.setItem('plugins', 'refuse')`);
    await open();
    await until(`document.body.dataset.panelLoaded !== undefined && ${station}`, 'the page loaded without a plugin list');
    assert.equal(await tabs(), 'general,mouse', 'tabs with the plugin list refused');
    await evaluate(`localStorage.removeItem('plugins')`);
  });
});
