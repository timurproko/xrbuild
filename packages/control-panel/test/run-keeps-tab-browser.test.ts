import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const packager = (name: string, label: string, target?: 'webxr') => ({ name, label, ...(target ? { target } : {}), needs: { built: true as const },
  identityFields: [{ key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// Run (the header's play button) starts the app on the Run tab's platform and preset, and the card stays on the tab
// the person is on: Build (on a Build-only platform) or Publish. Build gets its own platform back when the run ends.
test('Run from BUILD or PUBLISH starts the run on the Run platform and keeps the tab', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  f.server.panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => ({}) } as any }], problems: [] } as any;
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // Each run request is recorded with the platform saved when it was sent, and held until the test answers it.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch; window.__runs = []; window.__held = [];
      window.__answer = () => { const held = window.__held; window.__held = []; held.forEach(r => r()); };
      window.fetch = async (url, options = {}) => {
        if (options.method === 'POST' && /\\/(run|preview)$/.test(String(url))) {
          const project = await (await realFetch('/api/projects/launcher')).json();
          window.__runs.push({ url: String(url), body: JSON.parse(options.body || '{}'), platform: project.manifest.platform ?? '', target: project.manifest.target ?? '' });
          await new Promise(r => window.__held.push(r));
          return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return realFetch(url, options);
      };
    ` });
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
    const selectedTab = () => evaluate(`document.querySelector('[data-surface][aria-selected="true"]')?.dataset.surface`);
    const run = async (from: string, count: number) => {
      await until(`!!document.querySelector('#run-dock button:not([data-run-pause])') && !document.querySelector('#run-dock button:not([data-run-pause])').disabled`, 'Run is pressable');
      await evaluate(`document.querySelector('#run-dock button:not([data-run-pause])').click()`);
      await until(`window.__runs.length === ${count}`, `Run from ${from} sends the run request`);
      assert.equal(await selectedTab(), from, `while the run starts, ${from} stays selected`);
      await sleep(300);
      assert.equal(await selectedTab(), from, `${from} is still selected while the run is starting`);
      await evaluate(`window.__answer()`);
      await sleep(500);
      assert.equal(await selectedTab(), from, `${from} stays selected after the run request is answered`);
      return (await evaluate(`window.__runs[${count - 1}]`)) as any;
    };

    // The Run tab's platform (Desktop, the only one here).
    await tab('display');
    const runPlatform = (await f.get()).manifest.platform ?? '';
    assert.equal(await evaluate(`!!document.querySelector('[data-choice="host:station"], [data-choice="webxr:headset"]')`), false, 'Run offers no Build-only platform');

    // BUILD on Station (a Build-only platform): the run uses Desktop, Build stays, and gets Station back afterwards.
    await tab('build'); await platform('host:station');
    const fromBuild = await run('build', 1);
    assert.equal(fromBuild.platform, runPlatform, 'the run from Build uses the Run tab\'s platform');
    assert.match(fromBuild.url, /\/run$/);
    await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]')`, 'Build shows Station again when the run has ended');
    assert.equal(await selectedTab(), 'build');

    // BUILD on Headset (WebXR): the same.
    await platform('webxr:headset');
    const fromHeadset = await run('build', 2);
    assert.deepEqual([fromHeadset.platform, fromHeadset.target], [runPlatform, ''], 'the run from a Headset Build uses the Run tab\'s platform');
    await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`, 'Build shows Headset again when the run has ended');

    // PUBLISH: the run starts and Publish stays.
    await tab('publish');
    const fromPublish = await run('publish', 3);
    assert.equal(fromPublish.platform, runPlatform, 'the run from Publish uses the Run tab\'s platform');
    assert.equal(await selectedTab(), 'publish');
  });
});
