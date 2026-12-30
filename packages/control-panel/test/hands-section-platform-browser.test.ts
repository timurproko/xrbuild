import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// The HANDS section follows where the preset's hands run: Browser with a native-only preset has no HANDS on any workflow
// tab, and General does not list the saved Hand input (asked for: "make hands hidden if they not avaliable on some
// platform"); if HANDS was the open tab, the first remaining tab shows. Desktop keeps HANDS with its preset selector, Station follows Browser's Run slot; Headset shows only General and App. No
// placeholder tab stands in for a missing section.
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
      await until(`!!document.querySelector('#component-settings > .app-settings-card')?.getClientRects().length`, 'App is drawn');
      // Where the preset's hands run comes with the startup plugin read, which can answer well after App is drawn.
      await until(`document.body.dataset.panelLoaded !== undefined`, 'the startup reads finished');
    };
    const view = () => evaluate(`(() => { const card = document.querySelector('#component-settings');
      return { tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.dataset.tab),
        stacked: [...card.querySelectorAll('#settings-sections [data-settings-key]')].map(g => g.dataset.settingsKey),
        open: card.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab ?? null }; })()`) as Promise<any>;
    // A redraw waits for a running card height animation to end, so the tabs the plugin read decides can be drawn just
    // after the startup reads finish: each check waits for the tabs it expects, and fails naming the tabs drawn.
    const viewWhen = async (expected: (v: any) => boolean, message: string) => {
      let v: any;
      for (let i = 0; i < 150; i++) { v = await view(); if (expected(v)) return v; await sleep(50); }
      assert.fail(`${message} (${v.tabs.join(', ')})`);
    };

    const generalInputs = () => evaluate(`(async()=>{const d=document.querySelector('#component-settings [name="inputs"]')?.closest('.dropdown');if(!d)return null;d.querySelector('.dropdown-btn').click();await new Promise(r=>setTimeout(r,100));
      const items=[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>[e.textContent.trim(),e.getAttribute('aria-selected')]);d.querySelector('.dropdown-btn').click();return items;})()`);
    const inputsSettled = `!!document.querySelector('#component-settings [name="inputs"]') && document.querySelector('#component-settings [name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').getAttribute('aria-busy') !== 'true'`;
    const before = JSON.stringify((await f.get()).manifest);

    // Browser (WebXR, no platform): no HANDS on Run, Build or Publish; General does not list the Hand input.
    await choose('webxr', undefined);
    for (const surface of ['display', 'publish'] as const) {
      await open(surface);
      const v = await viewWhen(v => !v.tabs.includes('hands') && !v.stacked.includes('hands'), `Browser ${surface}: no HANDS`);
      assert.deepEqual(v.tabs.filter((tab: string) => !['general', 'mouse', 'hands', 'debug', 'render'].includes(tab)), [], 'no placeholder tab');
      await until(inputsSettled, `Browser ${surface}: Input knows what runs here`);
      assert.deepEqual(await generalInputs(), [['Mouse', 'true'], ['Keyboard', 'true']], `Browser ${surface}: General does not list the saved Hand input`);
    }
    // HANDS was the open tab: the first remaining tab shows instead.
    await open('display', 'hands');
    await viewWhen(v => !v.tabs.includes('hands') && v.open === v.tabs[0], 'no HANDS, and the first remaining tab is open');
    await evaluate(`localStorage.removeItem('panel.appSettingsCollapsed')`);

    // Desktop and Station (native): HANDS is there, with its preset selector and the adjustment entry, not inline fields.
    await choose(undefined, undefined);
    await open('display');
    await viewWhen(v => v.tabs.includes('hands'), 'Desktop keeps HANDS');
    assert.equal(await evaluate(`!!document.querySelector('[data-settings-key="hands"] [name="handPreset"]') && !!document.querySelector('[data-settings-key="hands"] [data-hands-adjust]')`), true, 'the preset selector and its gear');
    assert.equal(await evaluate(`document.querySelectorAll('.component-settings-card [data-presets-button]').length`), 1, 'one preset menu: Run presets in the header, no second one for Hands');
    await choose(undefined, 'station');
    await open('build');
    // Station packages Desktop's values whatever Run is on: its lower Settings are Desktop's, and this preset's hands run there.
    await viewWhen(v => v.tabs.includes('hands'), 'Station shows the Desktop settings');
    // Headset: only General and App.
    await choose('webxr', 'headset');
    await open('build');
    // (This fixture's Headset declares no Run fields, so General has nothing to show; settings-sections-locked covers both.)
    await viewWhen(v => v.tabs.every((tab: string) => tab === 'general'), 'Headset has no Settings tabs besides applicable General fields');
    const after = (await f.get()).manifest;
    assert.equal(JSON.stringify({ ...after, target: undefined, platform: undefined }), JSON.stringify({ ...JSON.parse(before), target: undefined, platform: undefined }), 'drawing Settings wrote nothing else');
  });
});
