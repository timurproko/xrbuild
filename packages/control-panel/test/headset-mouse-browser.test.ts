import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

// A packager that declares the WebXR target (the panel lists it as a headset platform) and one for the host target.
const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Settings has no MOUSE on a WebXR platform (Headset): it runs in a headset browser, with no mouse cursor. Desktop and
// Station keep MOUSE, on Build and Run alike, as does the stacked view's section list.
test('Build on a WebXR platform (Headset) hides MOUSE; Desktop, Station and Run keep it', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any, run: HEADSET_DECLARATION }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  const plugins = await f.request('GET', '/api/plugins');
  assert.deepEqual(plugins.json.headsetPlatforms, ['headset'], 'the panel lists the WebXR packager as a headset platform');
  const choose = async (target: 'webxr' | undefined, platform: string | undefined) => {
    const p = await f.get(), manifest = { ...p.manifest };
    if (target) manifest.target = target; else delete manifest.target;
    if (platform) manifest.platform = platform; else delete manifest.platform;
    const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
  };
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async (surface: 'build' | 'display') => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`localStorage.setItem('panel.surface', '${surface}'); Object.keys(localStorage).filter(k => (k.startsWith('panel.surfaceChoice.') || k.startsWith('panel.platformSlot.'))).forEach(k => localStorage.removeItem(k))`);
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('.settings-section-tabs [role="tab"]') && !!document.querySelector('.component-settings-card + .app-settings-card')`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
    };
    const sections = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      return { tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.textContent.trim().toLowerCase()),
        stacked: [...card.querySelectorAll('#settings-sections > .component-settings-group')].map(g => g.dataset.settingsSection) }; })()`) as Promise<any>;

    // Build on Headset (WebXR target): no MOUSE, neither as a tab nor as a stacked section.
    await choose('webxr', 'headset');
    await open('build');
    // Headset has GENERAL (its inputs) and the separate App card; no MOUSE or HANDS sections.
    const headset = ['general'];
    assert.deepEqual(await sections(), { tabs: headset, stacked: headset }, 'Headset: no MOUSE; GENERAL and APP');

    // Build on Station (host target) and on Desktop: MOUSE is there.
    await choose(undefined, 'station');
    await open('build');
    // Station shares the Browser slot: Settings read Browser's Run sections (Browser has no Render settings).
    const station = ['general', 'mouse', 'hands'], host = ['general', 'mouse', 'hands', 'render'];
    assert.deepEqual(await sections(), { tabs: station, stacked: station }, 'Station keeps MOUSE');
    await choose(undefined, undefined);
    await open('build');
    assert.deepEqual((await sections()).tabs, host, 'Desktop keeps MOUSE');

    // Run (the display surface) keeps MOUSE.
    await open('display');
    assert.deepEqual((await sections()).tabs, host, 'Run keeps MOUSE');
  });
});

// Every surface shows the Run platform's sections whatever tab came before: Desktop/Station the full set (GENERAL, MOUSE,
// HANDS with its gear, RENDER), Headset GENERAL. Publish shows the same Settings card, and Run and Build share
// the selected platform slot, so Headset on Build is Headset on Run and Publish.
test('RUN, PUBLISH and BUILD show the same Settings sections, in any order', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any, run: HEADSET_DECLARATION }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  f.server.panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => ({}) } as any }], problems: [] } as any;
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`localStorage.clear()`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('[data-surface="publish"]') && !document.querySelector('[data-surface="publish"]').disabled`, 'Publish is offered');
    const tab = async (surface: string) => {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `${surface} is shown`);
    };
    const platform = async (choice: string) => {
      await evaluate(`document.querySelector('[data-choice="${choice}"]').click()`);
      await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]')`, `${choice} is selected`);
    };
    const view = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      return { tabs: card ? [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.textContent.trim().toLowerCase()) : [], gear: !!card?.querySelector('[data-hands-adjust]') }; })()`) as Promise<any>;
    const settled = async (tabs: string[], message: string) => {
      for (let i = 0; i < 150 && JSON.stringify((await view()).tabs) !== JSON.stringify(tabs); i++) await sleep(50);
      assert.deepEqual(await view(), { tabs, gear: tabs.includes('hands') }, message);
      assert.ok(await evaluate(`document.querySelector('.component-settings-card + .app-settings-card')?.getClientRects().length`), message);
    };
    const full = ['general', 'mouse', 'hands', 'render'], station = ['general', 'mouse', 'hands'];
    await tab('display'); await settled(full, 'RUN');
    const headset = ['general'];
    await tab('publish'); await settled(full, 'RUN -> PUBLISH: the same sections');
    await tab('build'); await platform('webxr:headset'); await settled(headset, 'BUILD (Headset): GENERAL and APP; no MOUSE or HANDS');
    await tab('publish'); await settled(headset, 'BUILD (Headset) -> PUBLISH: Headset sections');
    await tab('build'); await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`, 'Build gets Headset back');
    await settled(headset, 'PUBLISH -> BUILD: Headset again');
    await tab('display'); await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`, 'Run follows the Headset slot');
    await settled(headset, 'BUILD (Headset) -> RUN: Headset sections');
    await tab('build'); await platform('host:station'); await settled(station, 'BUILD (Station): the Browser sections');
    await tab('display'); await settled(station, 'BUILD (Station) -> RUN: the Browser sections');
    await tab('publish'); await settled(station, 'BUILD (Station) -> PUBLISH: the Browser sections');
  });
});
