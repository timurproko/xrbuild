import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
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
  const client = runSettingsClient(f.server.url);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // Each run request is recorded, with the receipt of the settings it starts, and held until the test answers it.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch; window.__runs = []; window.__held = [];
      window.__answer = () => { const held = window.__held; window.__held = []; held.forEach(r => r()); };
      window.fetch = async (url, options = {}) => {
        if (options.method === 'POST' && /\\/(run|preview)$/.test(String(url))) {
          const body = JSON.parse(options.body || '{}');
          window.__runs.push({ url: String(url), body, platform: body.receipt?.platform });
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
    let buildChoice = '';
    const platform = async (choice: string) => {
      buildChoice = choice;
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
      // The run uses the Run tab's platform; Build keeps showing its own one meanwhile.
      if (from === 'build') assert.equal(await evaluate(`document.querySelector('[data-choice][aria-pressed="true"]')?.dataset.choice`), buildChoice, 'Build keeps its platform selected during the run');
      if (from === 'build') assert.equal(await evaluate(`document.querySelector('#act-version')?.name`), `plugins.${buildChoice.split(':')[1]}.version`, "Build keeps showing its own platform's package version during the run");
      await evaluate(`window.__answer()`);
      await sleep(500);
      assert.equal(await selectedTab(), from, `${from} stays selected after the run request is answered`);
      return (await evaluate(`window.__runs[${count - 1}]`)) as any;
    };

    // The Run tab's platform (Desktop). Run offers Headset (not playable, PR #182 item 10) but never Station.
    await tab('display');
    const runPlatform = (await client.view('launcher')).platform;
    assert.equal(runPlatform, 'desktop');
    assert.equal(await evaluate(`!!document.querySelector('[data-choice="host:station"]')`), false, 'Run offers no Build-only platform');

    // BUILD on Station (a Build-only platform): its slot is Browser on Run, so the run previews there and Build stays.
    await tab('build'); await platform('host:station');
    const fromBuild = await run('build', 1);
    assert.equal(fromBuild.platform, 'browser', 'the run from Build uses the Run tab\'s platform');
    assert.match(fromBuild.url, /\/preview$/);
    await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]')`, 'Build shows Station again when the run has ended');
    assert.equal(await selectedTab(), 'build');

    // BUILD on Headset: Run and Build share the selected slot (item 30), so Run is on Headset too, which does not run
    // (item 10): the header Run is disabled and nothing is sent.
    await platform('webxr:headset');
    await until(`!!document.querySelector('#run-dock button:not([data-run-pause])')?.disabled`, 'Run is disabled on the Headset slot');
    assert.equal(await evaluate(`window.__runs.length`), 1, 'no run request on Headset');
    await platform('host:station');

    // PUBLISH: the run starts and Publish stays.
    await tab('publish');
    const fromPublish = await run('publish', 2);
    assert.equal(fromPublish.platform, 'browser', 'the run from Publish uses the Run tab\'s platform');
    assert.equal(await selectedTab(), 'publish');
  });
});

// A run started from Build takes the Run tab's own platform from its receipt: nothing is saved for it, so other panel traffic
// while it starts (another job's progress, a page connecting) has no platform to move.
test('starting from Build saves no platform, whatever events arrive while it starts', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__es = []; const RealES = window.EventSource;
      window.EventSource = class extends RealES { constructor(...args) { super(...args); window.__es.push(this); } };
      const realFetch = window.fetch; window.__runs = []; window.__writes = []; window.__release = null;
      window.fetch = async (url, options = {}) => {
        if (options.method === 'POST' && /\\/(run|preview)$/.test(String(url))) {
          window.__runs.push({ url: String(url), platform: JSON.parse(options.body || '{}').receipt?.platform });
          await new Promise(r => window.__release = r);
          return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (options.method === 'PUT') window.__writes.push(String(url));
        return realFetch(url, options);
      };
    ` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('[data-surface="build"]') && !document.querySelector('[data-surface="build"]').disabled`, 'Build is offered');
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`!!document.querySelector('[data-choice="host:station"]')`, 'Build is shown');
    await evaluate(`document.querySelector('[data-choice="host:station"]').click()`);
    for (let i = 0; i < 100 && (await f.get()).manifest.platform !== 'station'; i++) await sleep(50);
    assert.equal((await f.get()).manifest.platform, 'station');
    await until(`!!document.querySelector('#run-dock button:not([data-run-pause])') && !document.querySelector('#run-dock button:not([data-run-pause])').disabled`, 'Run is pressable');
    await sleep(300);
    const before = await client.view('launcher');
    await evaluate(`window.__writes = []; document.querySelector('#run-dock button:not([data-run-pause])').click()`);
    await until(`window.__runs.length === 1 && !!window.__release`, 'the run is sent');
    await evaluate(`window.__es.forEach(es => {
      es.dispatchEvent(new MessageEvent('job', { data: '{}' }));
      es.dispatchEvent(new MessageEvent('run', { data: JSON.stringify({ projectId: null, mode: null, flat: false, phase: 'idle', startedMs: null, foreign: [] }) }));
    }); window.__release()`);
    await sleep(400);
    const run = await evaluate(`window.__runs[0]`) as any;
    assert.equal(run.platform, 'browser', 'the run uses the Run platform: Station on Build is Browser on Run');
    assert.match(run.url, /\/preview$/);
    assert.deepEqual(await evaluate(`window.__writes`), [], 'and saves nothing');
    assert.equal(await evaluate(`document.querySelector('[data-surface][aria-selected="true"]')?.dataset.surface`), 'build', 'Build stays selected');
    assert.equal(await evaluate(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]')`), true, 'Build still shows Station');
    const after = await client.view('launcher');
    assert.deepEqual([after.platform, after.slotRevision, (await f.get()).manifest.platform], ['browser', before.slotRevision, 'station']);
  });
});
