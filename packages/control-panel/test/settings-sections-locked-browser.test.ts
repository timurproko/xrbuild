import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { runPlatformChoiceOn } from '../ui/shared/models/portable-run-adapter.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// The panel's own background rebuild, which the test runner turns off, reloads the plugin services when it finishes and clears the
// lock set below; started outside the runner it would race the test.
process.env.XRB_BACKGROUND_REBUILD ||= 'off';

// While Publish or Build waits for a rebuild, the Settings card below shows exactly the sections it shows otherwise:
// the Run platform's on Run and Publish and the Build platform's on Build, never every section; the open section stays when switching tabs.
const HEADSET_TABS = ['display', 'pointer', 'hands', 'render', 'controller'], STATION_TABS = ['other', 'display', 'mouse', 'hands', 'render'], UNKNOWN_TABS: string[] = [];

test('a tab waiting for a rebuild shows the same Settings sections as otherwise', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async t => {
  const f = await componentSettingsFixture(t);
  const packagers = { found: [
    { dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } },
    { dir: f.core, packager: packager('station', 'Station') as any },
  ], problems: [] };
  f.server.panel.packagers = packagers;
  const publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => ({}) } as any }], problems: [] } as any;
  f.server.panel.publishers = publishers;
  // Waiting for a rebuild: plugin services pending with a problem only a rebuild clears (pending alone is a reload the panel
  // finishes by itself).
  const lockUntilRebuild = (locked: boolean) => Object.assign(f.server.panel as unknown as { servicesPending: boolean; servicesProblem: string | null },
    { servicesPending: locked, servicesProblem: locked ? 'Plugin discovery unavailable: plugins/station/xrb-plugin.json is not valid JSON' : null });
  const p = await f.get();
  const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, inputs: ['mouse', 'keyboard', 'hand'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));

  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${await evaluate(`document.querySelector('#detail')?.innerText ?? ''`)}`); };
    // Build gets no scope where the test cannot know its platform (Headset without its cached declaration, a Browser app): any of Launcher's counts.
    const settingsOn = (scope?: string) => until(scope ? `document.querySelector('#component-settings')?.dataset.dropdownScope === ${JSON.stringify(`launcher:${scope}`)}`
      : `document.querySelector('#component-settings')?.dataset.dropdownScope?.startsWith('launcher:')`, `Settings belongs to Launcher${scope ? ` on ${scope}` : ''}`);
    // Run and Publish show the Run platform the panel has saved. Until Run chooses one it follows the app's platform, so a Build save
    // can move it (Station makes it Browser, Headset makes it Headset); the page draws the earlier one until its Run settings read returns.
    const runScope = async () => {
      const { platform } = (await f.request('GET', '/api/projects/launcher/portable-run')).json, scope = runPlatformChoiceOn(platform);
      assert.ok(scope, `the saved Run platform ${platform} is one of the shared slots`);
      return scope;
    };
    const sections = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      return card ? [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.textContent.trim().toLowerCase()) : []; })()`) as Promise<string[]>;
    const openTab = () => evaluate(`document.querySelector('.component-settings-card .settings-section-tabs [aria-selected="true"]')?.dataset.tab ?? null`) as Promise<string | null>;
    const show = async (surface: 'display' | 'publish' | 'build', locked = false, scope?: string) => {
      await until(`!!document.querySelector('[data-surface="${surface}"]')`, `the ${surface} tab is drawn`);
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
      // Waiting, the tab's action is disabled and says why; the tab itself is drawn as otherwise.
      if (surface !== 'display') await until(`${locked ? '!!' : '!'}document.querySelector('[data-services-wait]')`, `${surface} ${locked ? 'waits' : 'does not wait'} for the rebuild`);
      await until(`!!document.querySelector('#component-settings > .app-settings-card')?.getClientRects().length`, 'App is drawn even without a platform declaration');
      await settingsOn(surface === 'build' ? scope : await runScope());
      return sections();
    };
    const choose = async (label: string, buildChoice: string) => {
      const button = `[...document.querySelectorAll('.platform-options [data-choice]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
      await until(`!!${button}`, `${label} is offered`);
      await evaluate(`${button}.click()`);
      await until(`${button}?.getAttribute('aria-pressed') === 'true'`, `${label} is chosen`);
      await settingsOn(buildChoice);
      // The reloads below read the saved Build platform, so the save has to have landed first.
      await until(`fetch('/api/projects/launcher/portable-run/build').then(r => r.json()).then(v => v.platform === ${JSON.stringify(buildChoice === 'webxr:headset' ? 'headset' : 'desktop')})`, `${label} is saved as the Build platform`);
    };
    // The narrow card shows Settings as tabs.
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`localStorage.setItem('panel.appSettingsCollapsed', '1')`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);

    const headsetCached = `!!JSON.parse(localStorage.getItem('panel.lastServices'))?.plugins?.platformRuns?.headset`;
    // Leave the cached Headset case last for the Browser-manifest check below.
    for (const [buildChoice, forgetPlugins] of [['Station', false], ['Station', true], ['Headset', true], ['Headset', false]] as const) {
      const choice = buildChoice === 'Station' ? 'host:station' : 'webxr:headset';
      // Unlocked: Run on its default, Build on the chosen platform, Publish.
      lockUntilRebuild(false); f.server.panel.packagers = packagers; f.server.panel.publishers = publishers;
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await show('build');
      await choose(buildChoice, choice);
      const build = await sections();
      assert.deepEqual(build, buildChoice === 'Headset' ? HEADSET_TABS : STATION_TABS, `unlocked ${buildChoice} Build settings`);
      const publish = await show('publish');
      const run = await show('display');

      await until(headsetCached, 'the checked Headset declaration is cached before services are locked');
      // Waiting for a rebuild: no packagers or publishers loaded yet.
      lockUntilRebuild(true); f.server.panel.packagers = { found: [], problems: [] }; f.server.panel.publishers = { found: [], problems: [] } as any;
      if (forgetPlugins) await evaluate(`localStorage.removeItem('panel.lastServices')`);
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      const lockedRun = await show('display');
      const lockedPublish = await show('publish', true);
      const lockedBuild = await show('build', true, forgetPlugins && buildChoice === 'Headset' ? undefined : choice);
      // Without a cached declaration the panel cannot invent a plugin's settings. Built-in sections still match.
      const unknownHeadset = buildChoice === 'Headset' && forgetPlugins;
      assert.deepEqual(publish, run, 'Publish shows the Run platform\'s sections');
      assert.deepEqual(lockedPublish, lockedRun, 'locked Publish shows the sections Run shows');
      const lockedMessage = `locked Build sections on ${buildChoice}${forgetPlugins ? ', without a service cache' : ''}`;
      // Until the plugin list answers, Build keeps its saved Headset with no sections; once it answers without Headset, Build falls back to Desktop.
      if (unknownHeadset) assert.ok([UNKNOWN_TABS, STATION_TABS].some(tabs => JSON.stringify(tabs) === JSON.stringify(lockedBuild)), `${lockedMessage}: ${lockedBuild}`);
      else assert.deepEqual(lockedBuild, build, lockedMessage);
    }

    // Build has no Browser option, so a Browser app's locked Build shows the same sections every time, and Run's platform is untouched.
    const browser = await f.get();
    const toBrowser = { ...browser.manifest, target: 'webxr' }; delete (toBrowser as any).platform;
    const put = await f.request('PUT', `/api/projects/${encodeURIComponent(browser.id)}/manifest`, { manifest: toBrowser, mtimeMs: browser.manifestMtimeMs, revision: browser.manifestRevision });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    const lockedBrowserBuild = await show('build', true);
    assert.deepEqual(await show('build', true), lockedBrowserBuild, 'and pressing Build again changes nothing');
    assert.notEqual((await f.request('GET', '/api/projects/launcher/portable-run')).json.platform, 'headset', 'Build never wrote the Run platform');

    // The open section stays when switching tabs where the other tab has it too.
    lockUntilRebuild(false); f.server.panel.packagers = packagers; f.server.panel.publishers = publishers;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await show('display', false);
    // Display and Publish have no Other tab, Build does: the section is chosen, so it is the one that stays open.
    await until(`!!document.querySelector('.component-settings-card .settings-section-tabs [data-tab="general"]')`, 'Runtime is open');
    await evaluate(`document.querySelector('.component-settings-card .settings-section-tabs [data-tab="general"]').click()`);
    await until(`document.querySelector('.component-settings-card .settings-section-tabs [aria-selected="true"]')?.dataset.tab === 'general'`, 'General is chosen');
    for (const surface of ['publish', 'build', 'display'] as const) {
      await show(surface, false);
      assert.equal(await openTab(), 'general', `Runtime stays open on ${surface}`);
      assert.ok(await evaluate(`document.querySelector('.app-settings-card [data-settings-library]')?.getClientRects().length`), `App stays visible on ${surface}`);
    }
  });
});
