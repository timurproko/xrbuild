import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// While Publish or Build is locked until a rebuild, the Settings card below shows exactly the sections it shows unlocked:
// the Run platform's, the same on Run, Publish and Build, never every section; the open section stays when switching tabs.
const HEADSET_TABS = ['runtime'], UNKNOWN_TABS: string[] = [];

test('a tab locked until rebuild shows the same Settings sections as unlocked', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async t => {
  const f = await componentSettingsFixture(t);
  const packagers = { found: [
    { dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } },
    { dir: f.core, packager: packager('station', 'Station') as any },
  ], problems: [] };
  f.server.panel.packagers = packagers;
  const publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => ({}) } as any }], problems: [] } as any;
  f.server.panel.publishers = publishers;
  const panel = f.server.panel as unknown as { servicesPending: boolean };
  const p = await f.get();
  const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, inputs: ['mouse', 'keyboard', 'hand'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));

  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${await evaluate(`document.querySelector('#detail')?.innerText ?? ''`)}`); };
    const settingsOn = (runChoice: string) => until(`document.querySelector('#component-settings')?.dataset.dropdownScope === ${JSON.stringify(`launcher:${runChoice}`)}`, `Settings belongs to Launcher on ${runChoice}`);
    const sections = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      return card ? [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.textContent.trim().toLowerCase()) : []; })()`) as Promise<string[]>;
    const openTab = () => evaluate(`document.querySelector('.component-settings-card .settings-section-tabs [aria-selected="true"]')?.dataset.tab ?? null`) as Promise<string | null>;
    const show = async (surface: 'display' | 'publish' | 'build', locked = false, runChoice?: string) => {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
      if (surface !== 'display') await until(`${locked ? '!!' : '!'}document.querySelector('[data-locked-by-rebuild]')`, `${surface} is ${locked ? '' : 'not '}locked`);
      await until(`!!document.querySelector('#component-settings > .app-settings-card')?.getClientRects().length`, 'App is drawn even without a platform declaration');
      if (runChoice) await settingsOn(runChoice);
      return sections();
    };
    const choose = async (label: string, platform: string, runChoice: string) => {
      const button = `[...document.querySelectorAll('.platform-options [data-choice]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
      await until(`!!${button}`, `${label} is offered`);
      await evaluate(`${button}.click()`);
      await until(`${button}?.getAttribute('aria-pressed') === 'true'`, `${label} is chosen`);
      await until(`(async()=>{
        const reply = await fetch('/api/projects/launcher/active-run-slot');
        return reply.ok && (await reply.json()).platform === ${JSON.stringify(platform)};
      })()`, `${label} saves the shared Run slot`);
      await settingsOn(runChoice);
    };
    // The narrow card shows Settings as tabs.
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`localStorage.setItem('panel.appSettingsCollapsed', '1')`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);

    const headsetCached = `!!JSON.parse(localStorage.getItem('panel.lastServices'))?.plugins?.platformRuns?.headset`;
    // Leave the cached Headset case last for the Browser-manifest check below.
    for (const [buildChoice, forgetPlugins] of [['Station', false], ['Station', true], ['Headset', true], ['Headset', false]] as const) {
      // Station Build pairs with Browser Run; Headset uses the same choice on both surfaces.
      const [platform, runChoice] = buildChoice === 'Station' ? ['browser', 'webxr:'] : ['headset', 'webxr:headset'];
      // Unlocked: Run on its default, Build on the chosen platform, Publish.
      panel.servicesPending = false; f.server.panel.packagers = packagers; f.server.panel.publishers = publishers;
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await show('build');
      await choose(buildChoice, platform, runChoice);
      const build = await sections();
      if (buildChoice === 'Headset') assert.deepEqual(build, HEADSET_TABS, 'unlocked Headset settings come from its Run declaration');
      const publish = await show('publish', false, runChoice);
      // Run and Build share the selected platform slot (PR #182 item 30): Run shows the slot chosen on Build.
      const run = await show('display', false, runChoice);

      await until(headsetCached, 'the checked Headset declaration is cached before services are locked');
      // Locked until rebuild: no packagers or publishers loaded yet.
      panel.servicesPending = true; f.server.panel.packagers = { found: [], problems: [] }; f.server.panel.publishers = { found: [], problems: [] } as any;
      if (forgetPlugins) await evaluate(`localStorage.removeItem('panel.lastServices')`);
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      const lockedRun = await show('display', false, runChoice);
      const lockedPublish = await show('publish', true, runChoice);
      const lockedBuild = await show('build', true, runChoice);
      // Without a cached declaration the panel cannot invent a plugin's settings. Built-in sections still match.
      const unknownHeadset = buildChoice === 'Headset' && forgetPlugins;
      assert.deepEqual(publish, run, 'Publish shows the Run platform\'s sections');
      assert.deepEqual(build, run, 'Build shows the Run platform\'s sections');
      assert.deepEqual(lockedRun, unknownHeadset ? UNKNOWN_TABS : run, 'Run only shows settings for known declarations');
      assert.deepEqual(lockedPublish, lockedRun, 'locked Publish shows the sections Run shows');
      assert.deepEqual(lockedBuild, lockedRun, `locked Build sections on ${buildChoice}${forgetPlugins ? ', without a service cache' : ''}`);
    }

    // Build has no Browser option, so a Browser app must keep its saved Headset Build slot even when locked.
    const browser = await f.get();
    const toBrowser = { ...browser.manifest, target: 'webxr' }; delete (toBrowser as any).platform;
    const put = await f.request('PUT', `/api/projects/${encodeURIComponent(browser.id)}/manifest`, { manifest: toBrowser, mtimeMs: browser.manifestMtimeMs, revision: browser.manifestRevision });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    assert.deepEqual(await show('build', true, 'webxr:headset'), HEADSET_TABS, 'locked Build on a Browser app keeps Build and its Headset tabs');
    assert.deepEqual(await show('build', true, 'webxr:headset'), HEADSET_TABS, 'and pressing Build again changes nothing');
    assert.equal((await f.request('GET', '/api/projects/launcher/portable-run')).json.platform, 'headset', 'the saved Run platform stays Headset');

    // The open section stays when switching tabs where the other tab has it too.
    panel.servicesPending = false; f.server.panel.packagers = packagers; f.server.panel.publishers = publishers;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await show('display', false, 'webxr:headset');
    await until(`document.querySelector('.component-settings-card .settings-section-tabs [aria-selected="true"]')?.dataset.tab === 'general'`, 'Runtime is open');
    for (const surface of ['publish', 'build', 'display'] as const) {
      await show(surface, false, 'webxr:headset');
      assert.equal(await openTab(), 'general', `Runtime stays open on ${surface}`);
      assert.ok(await evaluate(`document.querySelector('.app-settings-card [data-settings-library]')?.getClientRects().length`), `App stays visible on ${surface}`);
    }
  });
});
