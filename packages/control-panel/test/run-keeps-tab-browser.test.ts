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
    const runPlatform = (await f.get()).manifest.platform ?? '';
    assert.equal(await evaluate(`!!document.querySelector('[data-choice="host:station"]')`), false, 'Run offers no Build-only platform');

    // BUILD on Station (a Build-only platform): the run uses Desktop, Build stays, and gets Station back afterwards.
    await tab('build'); await platform('host:station');
    const fromBuild = await run('build', 1);
    assert.equal(fromBuild.platform, runPlatform, 'the run from Build uses the Run tab\'s platform');
    assert.equal(fromBuild.body.versionFrom, 'host:station', 'the run from Build shows the version Build shows for Station');
    assert.match(fromBuild.url, /\/run$/);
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
    assert.equal(fromPublish.platform, runPlatform, 'the run from Publish uses the Run tab\'s platform');
    assert.equal(await selectedTab(), 'publish');
  });
});

// While Run saves the Run platform (a slow save here), other panel traffic arrives: another job's progress (`job`) and a
// panel tab connecting (`run`, idle). Neither may give Build its platform back under the starting run: the run uses
// the Run tab's platform every time.
test('job and run events during the Run platform save do not move the run to the Build platform', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', 'webxr') as any }, { dir: f.core, packager: packager('station', 'Station') as any }], problems: [] };
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__es = []; const RealES = window.EventSource;
      window.EventSource = class extends RealES { constructor(...args) { super(...args); window.__es.push(this); } };
      const realFetch = window.fetch; window.__runs = []; window.__slow = false; window.__saving = 0;
      window.fetch = async (url, options = {}) => {
        if (options.method === 'POST' && /\\/(run|preview)$/.test(String(url))) {
          const project = await (await realFetch('/api/projects/launcher')).json();
          window.__runs.push({ url: String(url), platform: project.manifest.platform ?? '', target: project.manifest.target ?? '' });
          return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (window.__slow && options.method === 'PUT' && /manifest$/.test(String(url))) { window.__saving++; await new Promise(r => setTimeout(r, 800)); }
        return realFetch(url, options);
      };
    ` });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`localStorage.clear()`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('[data-surface="build"]') && !document.querySelector('[data-surface="build"]').disabled`, 'Build is offered');
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await until(`document.querySelector('[data-surface="display"]')?.getAttribute('aria-selected') === 'true'`, 'Run is shown');
    const runPlatform = (await f.get()).manifest.platform ?? '';
    const press = async (choice: string, events: string, count: number) => {
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('[data-surface="build"]')?.getAttribute('aria-selected') === 'true'`, 'Build is shown');
      await evaluate(`document.querySelector('[data-choice="${choice}"]').click()`);
      await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]')`, `${choice} is selected`);
      for (let i = 0; i < 100 && (await f.get()).manifest.platform !== choice.split(':')[1]; i++) await sleep(50);
      await until(`!!document.querySelector('#run-dock button:not([data-run-pause])') && !document.querySelector('#run-dock button:not([data-run-pause])').disabled`, 'Run is pressable');
      await sleep(300);
      await evaluate(`window.__slow = true; window.__saving = 0`);
      await evaluate(`document.querySelector('#run-dock button:not([data-run-pause])').click()`);
      await until(`window.__saving > 0`, 'Run saves the Run platform');
      // Mid-save: other panel traffic.
      await evaluate(`window.__es.forEach(es => { ${events} })`);
      await until(`window.__runs.length === ${count}`, 'the run is sent');
      await evaluate(`window.__slow = false`);
      assert.equal(await evaluate(`document.querySelector('[data-surface][aria-selected="true"]')?.dataset.surface`), 'build', 'Build stays selected');
      return (await evaluate(`window.__runs[${count - 1}]`)) as any;
    };
    const job = `es.dispatchEvent(new MessageEvent('job', { data: '{}' }))`;
    const idle = `es.dispatchEvent(new MessageEvent('run', { data: JSON.stringify({ projectId: null, mode: null, flat: false, phase: 'idle', startedMs: null, foreign: [] }) }))`;
    const station = await press('host:station', job, 1);
    assert.deepEqual([station.platform, station.target], [runPlatform, ''], 'a job event mid-save: the run still uses the Run platform');
    await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]')`, 'Build gets Station back after the run');
    // Run and Build share the selected slot (Headset on Build is Headset on Run, which does not run here); Station's
    // slot runs the Run tab's own platform, so the events must not move that run to Station either.
    const again = await press('host:station', `${job}; ${idle}`, 2);
    assert.deepEqual([again.platform, again.target], [runPlatform, ''], 'job and run events mid-save: a Station Build still runs the Run platform, not a preview');
    assert.match(again.url, /\/run$/);
  });
});
