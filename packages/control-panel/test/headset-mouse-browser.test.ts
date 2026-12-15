import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

// A packager that declares the WebXR target (the panel lists it as a headset platform) and one for the host target.
const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Settings has no MOUSE for a Build on a WebXR platform (Headset): its package runs in a headset browser, with no
// mouse cursor. Desktop and Station builds and the Run tab keep MOUSE, as does the stacked view's section list.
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
      await until(`!!document.querySelector('.settings-section-tabs [role="tab"]') && !!document.querySelector('[data-settings-section="ui kit"]')`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
    };
    const sections = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      return { tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.textContent.trim().toLowerCase()),
        stacked: [...card.querySelectorAll('#component-settings > .component-settings-group')].map(g => g.dataset.settingsSection) }; })()`) as Promise<any>;

    // Build on Headset (WebXR target): no MOUSE, neither as a tab nor as a stacked section.
    await choose('webxr', 'headset');
    await open('build');
    // Headset Build has RUN (its presets), LEFT and RIGHT while Controllers is selected (the default), and UI KIT; no
    // MOUSE or HANDS sections (PR #182 items 11 and 27, verified live by the owner).
    const headset = ['run', 'left', 'right', 'ui kit'];
    assert.deepEqual(await sections(), { tabs: headset, stacked: headset }, 'Headset: no MOUSE; RUN, LEFT and RIGHT instead');

    // Build on Station (host target) and on Desktop: MOUSE is there.
    await choose(undefined, 'station');
    await open('build');
    assert.deepEqual(await sections(), { tabs: ['run', 'mouse', 'hands', 'ui kit'], stacked: ['run', 'mouse', 'hands', 'ui kit'] }, 'Station keeps MOUSE');
    await choose(undefined, undefined);
    await open('build');
    assert.deepEqual((await sections()).tabs, ['run', 'mouse', 'hands', 'ui kit'], 'Desktop keeps MOUSE');

    // Run (the display surface) keeps MOUSE.
    await open('display');
    assert.deepEqual((await sections()).tabs, ['run', 'mouse', 'hands', 'ui kit'], 'Run keeps MOUSE');
  });
});

// Each surface shows its platform's sections whatever tab came before: Run and Desktop/Station Build the full set (RUN,
// MOUSE, HANDS with its gear, UI KIT), Headset RUN/LEFT/RIGHT/UI KIT. Publish has no settings card (PR #182 item 13), and
// Run and Build share the selected platform slot (item 30), so Headset on Build is Headset on Run.
test('RUN, PUBLISH and BUILD each show their own Settings sections, in any order', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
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
    };
    const full = ['run', 'mouse', 'hands', 'ui kit'];
    await tab('display'); await settled(full, 'RUN');
    const headset = ['run', 'left', 'right', 'ui kit'];
    await tab('publish'); await settled([], 'RUN -> PUBLISH: no settings card');
    await tab('build'); await platform('webxr:headset'); await settled(headset, 'BUILD (Headset): RUN, LEFT, RIGHT; no MOUSE or HANDS');
    await tab('publish'); await settled([], 'BUILD (Headset) -> PUBLISH: no settings card');
    await tab('build'); await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`, 'Build gets Headset back');
    await settled(headset, 'PUBLISH -> BUILD: Headset again');
    await tab('display'); await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`, 'Run follows the Headset slot');
    await settled(headset, 'BUILD (Headset) -> RUN: Headset sections');
    await tab('build'); await platform('host:station'); await settled(full, 'BUILD (Station): the full set');
    await tab('display'); await settled(full, 'BUILD (Station) -> RUN: the full set');
    await tab('publish'); await settled([], 'BUILD (Station) -> PUBLISH: no settings card');
  });
});

// What a Headset build packages: no host configuration at all, so no cursor or cursor scale goes into it; a Station
// or Desktop build carries both (Settings > Mouse).
test('a Headset build packages no cursor; a host build carries cursor and scale', async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any, run: HEADSET_DECLARATION }], problems: [] };
  const own = { ...(await f.get()).manifest, cursor: 'arrow', cursorScale: 3 };
  const inputs = (manifest: object) => (f.server.panel as any).packageRunInputs(manifest, {}, { cursor: 'arrow', cursorScale: 3 });
  const headset = await inputs({ ...own, target: 'webxr', platform: 'headset' });
  assert.equal(headset.config, undefined, 'a Headset package gets no host config, so no cursor');
  const host = await inputs({ ...own, display: 'desktop', inputs: ['mouse', 'keyboard'] });
  assert.equal(host.config?.cursor, 'arrow'); assert.equal(host.config?.cursorScale, 3);
});
