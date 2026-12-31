// While the panel reloads its plugin services, or waits for a rebuild to load them, it answers an app's packaging and
// publication empty. The app card keeps what it showed: every platform, the package title and version, Embedded, the
// Builds list and the Publish tab, with only Build and Publish disabled until the services are back. The owner asked for
// the card to stay whole while the panel updates, and to stay drawn and usable, not locked, while a rebuild is pending.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const packager = (name: string, label: string, extra: object = {}) => ({ name, label, ...extra,
  identityFields: [{ key: 'id', label: 'Package ID', kind: 'text', required: true, hidden: true }, { key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [], build: async () => { throw new Error('fixture: no build'); } });

// The Build tab of an app on Station with two earlier builds, as the person sees it, and the lower card's platform.
const SHOWN = `(() => ({
  tabs: [...document.querySelectorAll('.project-workflow-tabs [role=tab]')].map(tab => tab.textContent.trim()),
  platforms: [...document.querySelectorAll('.platform-options [data-choice]')].map(b => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' ? ' (chosen)' : '')),
  embedded: !!document.querySelector('#act-embed'),
  title: document.querySelector('[name="plugins.station.title"]')?.value ?? null,
  version: document.querySelector('#act-version')?.value ?? null,
  builds: document.querySelectorAll('#packages .item').length,
  settings: document.querySelector('#component-settings')?.dataset.dropdownScope ?? null,
  locked: /Locked until rebuild/.test(document.querySelector('#detail').innerText),
}))()`;
const STATION_BUILD = { tabs: ['Run', 'Publish', 'Build'], platforms: ['Desktop', 'Station (chosen)', 'Headset'], embedded: true, title: 'Launcher2027', version: '0.1.6', builds: 2,
  settings: 'launcher:host:station', locked: false };
const BUILD_WAIT = `[document.querySelector('#act-package')?.disabled ?? null, document.querySelector('[data-services-wait]')?.dataset.tooltip ?? null]`;
const HINT = `[...document.querySelectorAll('.ds-tooltip')].find(tip => tip.matches(':popover-open'))?.textContent ?? null`;

test('the app card keeps its platforms, package fields, Builds and Publish while plugin services reload or wait for a rebuild', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async t => {
  const f = await componentSettingsFixture(t);
  const panel = f.server.panel as any;
  const packagers = { found: [
    { dir: f.core, packager: packager('headset', 'Headset', { target: 'webxr', content: 'published' }) as any, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } },
    { dir: f.core, packager: packager('station', 'Station') as any },
  ], problems: [] };
  const publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '' }), publish: async () => ({}) } as any }], problems: [] } as any;
  const loaded = () => Object.assign(panel, { packagers, publishers, servicesPending: false, servicesProblem: null });
  loaded();
  const p = await f.get();
  const saved = await f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, platform: 'station',
    plugins: { ...p.manifest.plugins, station: { id: 'com.example.launcher', title: 'Launcher2027', version: '0.1.6' } } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  for (const version of ['0.1.4', '0.1.5']) {
    const dir = path.join(f.workspace, 'builds/station', version), stage = path.join(f.workspace, `stage-${version}`);
    await fs.mkdir(dir, { recursive: true }); await fs.mkdir(stage, { recursive: true });
    await fs.writeFile(path.join(stage, 'package.json'), JSON.stringify({ id: 'com.example.launcher', title: 'Launcher2027', version }));
    const zipped = spawnSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', path.join(dir, 'Launcher2027.zip'), '-C', stage, 'package.json']);
    assert.equal(zipped.status, 0, String(zipped.stderr));
  }

  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${await evaluate(`document.querySelector('#detail')?.innerText ?? ''`)}`); };
    // What the pointer over the disabled Build reads: the reason once, not behind the button's accessible name.
    const buildHint = async () => {
      const at = await evaluate(`(() => { const box = document.querySelector('#act-package').getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await until(`${HINT} !== null`, 'a hint shows over Build');
      const hint = await evaluate(HINT);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
      await until(`${HINT} === null`, 'the hint leaves with the pointer');
      return hint;
    };
    const surface = async (name: 'publish' | 'build') => {
      await evaluate(`document.querySelector('[data-surface="${name}"]').click()`);
      await until(`document.querySelector('[data-surface="${name}"]')?.getAttribute('aria-selected') === 'true'`, `${name} is shown`);
    };
    // The panel tells the page its plugins and projects changed, as it does when services load; the page reads both again.
    const announce = () => { f.server.hub.send('plugins-changed', {}); f.server.hub.send('projects-changed', {}); };
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('body[data-panel-loaded] [data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('[data-surface="build"]')`, 'the app card is drawn');
      await surface('build');
    };

    await open();
    await until(`document.querySelectorAll('#packages .item').length === 2`, 'Station with its two builds');
    await until(`${BUILD_WAIT}[0] === false`, 'Build can start once the hand preset is checked');
    assert.deepEqual(await evaluate(SHOWN), STATION_BUILD, 'Build as loaded');
    assert.equal(await evaluate(`${BUILD_WAIT}[1]`), null, 'Build does not wait for the services');

    // A reload of the plugin services, held after the panel emptied its lists (as a background reload does once running
    // work ends). The page reads the panel meanwhile.
    const discover = panel.discoverPluginServices, held = Promise.withResolvers<void>();
    // Only the reload's own discovery (two arguments) waits; a scan a read starts meanwhile (three) goes through.
    panel.discoverPluginServices = (...args: unknown[]) => args.length > 2 ? discover(...args) : held.promise.then(() => { throw new Error('fixture: reload stopped'); });
    panel.servicesPending = true;
    const reload = panel.plugins.refreshPluginServices().catch(() => {});
    for (let i = 0; i < 100 && panel.packagers.found.length; i++) await sleep(20);
    assert.equal(panel.packagers.found.length, 0, 'the panel lists no packagers while it reloads them');
    announce();
    await until(`${BUILD_WAIT}[1] === 'Refreshing'`, 'Build waits while the services reload');
    assert.deepEqual(await evaluate(SHOWN), STATION_BUILD, 'Build while the services reload');
    assert.equal(await evaluate(`document.querySelector('#act-package').disabled`), true);
    assert.equal(await buildHint(), 'Refreshing');
    held.resolve(); await reload;
    panel.discoverPluginServices = discover;

    loaded(); announce();
    await until(`${BUILD_WAIT}[0] === false`, 'Build can start again once the services are back');
    assert.deepEqual(await evaluate(SHOWN), STATION_BUILD, 'Build once the services are back');

    // Discovery failed: a rebuild loads the services again, and Build and Publish prepare it in their own job. Nothing is locked.
    const rebuildNeeded = () => Object.assign(panel, { packagers: { found: [], problems: ['Plugin discovery unavailable'] }, publishers: { found: [], problems: ['Plugin discovery unavailable'] },
      servicesPending: true, servicesProblem: 'Plugin discovery unavailable: plugins/station/xrb-plugin.json is not valid JSON' });
    rebuildNeeded(); announce();
    await until(`${BUILD_WAIT}[0] === false`, 'Build stays usable while a rebuild is pending');
    assert.deepEqual(await evaluate(SHOWN), STATION_BUILD, 'Build while a rebuild is pending');
    assert.equal(await evaluate(`${BUILD_WAIT}[1]`), null, 'Build does not wait for the rebuild');
    await surface('publish');
    await until(`!!document.querySelector('#act-publish')`, 'Publish keeps its form');
    assert.deepEqual(await evaluate(`[document.querySelector('[name="publication.publisher"]')?.value, document.querySelector('[name="publication.slug"]')?.value,
      document.querySelector('[data-services-wait]')?.dataset.tooltip ?? null]`), ['fixture', 'launcher', null]);

    // A page opened while the rebuild is still pending draws the card this browser last saw.
    await open();
    await until(`document.querySelectorAll('#packages .item').length === 2`, 'the reopened page lists the builds');
    assert.deepEqual(await evaluate(SHOWN), STATION_BUILD, 'Build on a page opened while a rebuild is pending');
    // The services are absent, so Build says Refreshing while the background rebuild loads them; it never says to rebuild.
    // A new page checks the hand preset first and Build names that check until it lands, which can be after the builds
    // are listed: the hint is read once the page shows it.
    await until(`${BUILD_WAIT}[1] !== null`, 'the reopened page says why Build waits');
    assert.equal(await evaluate(`${BUILD_WAIT}[1]`), 'Refreshing', 'the reopened page names no rebuild');
  });
});
