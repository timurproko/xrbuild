import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Settings' input sections follow the Input list: where the platform cannot run the preset's hands (Browser with a
// native-only preset), the Input list has no Hands and Settings has no HANDS either, on Run and Publish; if HANDS
// was the open tab, the first remaining tab shows. Desktop and Station keep HANDS; a Headset build never had it.
test('Settings has no HANDS where the platform does not offer Hands as an input', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  f.server.panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => ({}) } as any }], problems: [] } as any;
  const choose = async (target: 'webxr' | undefined, platform: string | undefined) => {
    const p = await f.get(), manifest = { ...p.manifest, inputs: ['mouse', 'keyboard', 'hand'] };
    if (target) manifest.target = target; else delete manifest.target;
    if (platform) manifest.platform = platform; else delete manifest.platform;
    const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
  };
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // Presets whose hands run natively (Desktop, Station) and not in the browser.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      window.fetch = async (url, options) => {
        const response = await realFetch(url, options);
        if (!/\\/api\\/plugins$/.test(String(url)) || (options?.method ?? 'GET') !== 'GET') return response;
        const body = await response.json();
        for (const preset of Object.values(body.handAvailability ?? {})) {
          preset.native = { available: true, provider: null, reason: '', mismatch: false };
          preset.webxr = { available: false, provider: null, reason: 'The chosen hand tracking does not run in the browser', mismatch: true };
        }
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      };
    ` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async (surface: 'build' | 'display' | 'publish', openTab?: string) => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`localStorage.setItem('panel.surface', '${surface}'); Object.keys(localStorage).filter(k => (k.startsWith('panel.surfaceChoice.') || k.startsWith('panel.platformSlot.'))).forEach(k => localStorage.removeItem(k))`);
      if (openTab) await evaluate(`localStorage.setItem('panel.appSettingsTab', '${openTab}'); localStorage.setItem('panel.appSettingsCollapsed', '1')`);
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('[data-surface="${surface}"]') && !document.querySelector('[data-surface="${surface}"]').disabled`, `${surface} is offered`);
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
      // Publish has no settings card (PR #182 item 13).
      if (surface === 'publish') await until(`!document.querySelector('.component-settings-card')`, 'Publish has no settings card');
      else await until(`!!document.querySelector('[data-settings-section="ui kit"]')`, 'Settings is drawn');
      await sleep(300);
    };
    const view = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      return { tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.dataset.tab),
        stacked: [...card.querySelectorAll('#component-settings > .component-settings-group')].map(g => g.dataset.settingsSection),
        open: card.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab ?? null }; })()`) as Promise<any>;

    // Browser (WebXR, no platform): no HANDS on Run (Build has no Browser platform: Desktop, Station, Headset; Publish has
    // no settings card at all, PR #182 item 13).
    await choose('webxr', undefined);
    await open('display');
    const v = await view();
    assert.ok(!v.tabs.includes('hands') && !v.stacked.includes('hands'), `Browser Run: no HANDS (${v.tabs.join(', ')})`);
    assert.ok(v.tabs.includes('ui kit'), 'Browser Run: the other sections stay');
    await open('publish');
    assert.equal(await evaluate(`!!document.querySelector('.component-settings-card')`), false, 'Publish has no settings card');
    // HANDS was the open tab: the first remaining tab shows instead.
    await open('display', 'hands');
    const fallback = await view();
    assert.ok(!fallback.tabs.includes('hands'));
    assert.equal(fallback.open, fallback.tabs[0], 'the first remaining tab is open');
    await evaluate(`localStorage.removeItem('panel.appSettingsCollapsed')`);

    // Desktop and Station (native): HANDS is there.
    await choose(undefined, undefined);
    await open('display');
    assert.ok((await view()).tabs.includes('hands'), 'Desktop keeps HANDS');
    await choose(undefined, 'station');
    await open('build');
    assert.ok((await view()).tabs.includes('hands'), 'Station keeps HANDS');
    // Headset build: no HANDS, as before.
    await choose('webxr', 'headset');
    await open('build');
    assert.ok(!(await view()).tabs.includes('hands'), 'Headset build has no HANDS');
  });
});
