import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { PROVIDER_LABEL } from './helpers/hands-provider.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';

// While a Rebuild runs, the plugin list the panel reads can lack the hand tracker being rebuilt. Metadata only: a
// workspace tracker that runs natively (Desktop, not in the browser), chosen in Hands; no device or native host starts.
async function nativeTracker(core: string, workspace: string) {
  const plugin = path.join(workspace, 'plugins', 'alpha');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker alpha', type: 'input', version: '1.0.0', handProviders: [{ version: 1, id: 'alpha', runtimeName: 'tracker-alpha', transport: 'native', purpose: 'tracked' }] }));
  await saveHandsState(core, workspace, { owner: 'workspace:alpha', id: 'alpha' }, (await readHandsState(core, workspace)).revision);
  const tracker = { name: 'tracker-alpha', role: 'input' as const, builtin: false, path: path.join(plugin, 'bin', 'alpha.dll'), version: '1', description: 'metadata only' };
  const inventory = { built: true };
  return { inventory, providers: async () => ({ providers: inventory.built ? [tracker] : [], error: null, rejected: [] }) };
}

/** With XRB_PROOF_DIR set, a picture of the Settings card, drawn whole on a tall page, from its top or around `around`. */
async function captureSettings(send: (method: string, params?: object) => Promise<any>, evaluate: (expression: string) => Promise<any>, name: string, around?: string) {
  if (!process.env.XRB_PROOF_DIR) return;
  await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 754, height: 1800, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const { x, y: top, width, height } = JSON.parse(await evaluate(`JSON.stringify(document.querySelector('#component-settings').getBoundingClientRect())`) as string);
  const focus = around ? JSON.parse(await evaluate(`JSON.stringify(document.querySelector(${JSON.stringify(around)}).getBoundingClientRect())`) as string) : null;
  const y = focus ? Math.max(top, focus.top - 260) : top;
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width, height: Math.min(top + height - y, 520), scale: 1 } });
  await send('Emulation.clearDeviceMetricsOverride');
  await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, name), Buffer.from(data, 'base64'));
}

/** A Rebuild held until `during` has run, which changes what the plugins list while it runs. */
async function rebuild(server: ReturnType<typeof createServer>, evaluate: (expression: string) => Promise<any>, during: () => Promise<void>) {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const job = server.panel.jobs.start('host-rebuild', null, 'Fixture Rebuild', () => held);
  try {
    for (let i = 0; !await evaluate(`[...document.xrbConsole.jobs.values()].some(job => job.kind === 'host-rebuild' && job.state === 'running')`); i++) {
      if (i > 200) assert.fail('the page sees the rebuild');
      await sleep(50);
    }
    await during();
  } finally { release(); await server.panel.jobs.wait(job); }
}

test('While plugins rebuild, the Apps page keeps the Hands tab and Input as the plugins read before showed them', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  // Viewer runs on Desktop, where the tracker runs; Launcher on Browser, where it does not.
  const f = await componentSettingsFixture(t, { plain: { name: 'Viewer' }, launcher: { target: 'webxr' } });
  const tracker = await nativeTracker(f.core, f.workspace);
  f.server.panel.nativeProviders = tracker.providers;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      window.pluginReads = 0;
      window.fetch = async (input, options) => {
        const response = await realFetch(input, options);
        if (new URL(input, location.href).pathname === '/api/plugins' && (options?.method ?? 'GET') === 'GET') window.pluginReads++;
        return response;
      };
    ` });
    const shown = async () => JSON.parse(await evaluate(`JSON.stringify((() => {
      const card = document.querySelector('#component-settings'), input = card?.querySelector('[name="inputs"]'), button = input?.closest('.dropdown')?.querySelector('.dropdown-btn');
      return { tabs: [...card?.querySelectorAll('.settings-section-tabs [role="tab"]') ?? []].map(tab => tab.dataset.tab).join(','),
        inputs: JSON.parse(input?.value || 'null'), label: button?.textContent.trim(), disabled: !!button?.disabled };
    })())`) as string);
    const until = async (expected: (view: any) => boolean, message: string) => {
      let view: any;
      for (let i = 0; i < 200; i++) { view = await shown(); if (expected(view)) return view; await sleep(50); }
      assert.fail(`${message}: ${JSON.stringify(view)}`);
    };
    /** Every state drawn from the moment the tracker goes until a plugin list read while the rebuild runs has been drawn. */
    const whileRebuilding = async () => {
      const reads = await evaluate('window.pluginReads') as number, drawn: string[] = [];
      tracker.inventory.built = false;
      f.server.hub.send('plugins-changed', {});
      for (let i = 0; i < 200 && await evaluate('window.pluginReads') as number <= reads; i++) { drawn.push(JSON.stringify(await shown())); await sleep(25); }
      for (let i = 0; i < 20; i++) { drawn.push(JSON.stringify(await shown())); await sleep(25); }
      assert.ok(await evaluate('window.pluginReads') as number > reads, 'the plugins were read while the rebuild ran');
      return [...new Set(drawn)].map(view => JSON.parse(view));
    };
    const capture = (name: string) => captureSettings(send, evaluate, name);
    const open = async (id: string) => {
      await evaluate(`document.querySelector('.proj[data-id="${id}"]').click()`);
    };
    await navigate(`${f.server.url}?project=launcher`, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('.proj[data-id="plain"]')`);

    // Desktop: the Hands tab stays, and Input keeps Hands checked, disabled and reading Refreshing, until the tracker returns.
    await open('plain');
    const desktop = await until(view => view.tabs.includes('hands') && view.label === '3 selected' && !view.disabled, 'Desktop offers Hands');
    await rebuild(f.server, evaluate, async () => {
      const refreshing = { ...desktop, label: 'Refreshing', disabled: true };
      const drawn = await whileRebuilding();
      await capture('desktop-during-rebuild.png');
      assert.deepEqual(drawn.filter(view => JSON.stringify(view) !== JSON.stringify(desktop) && JSON.stringify(view) !== JSON.stringify(refreshing)), [], 'nothing else is drawn meanwhile');
      assert.deepEqual(drawn.at(-1), refreshing, 'Input reads Refreshing with Hands kept, and the Hands tab stays');
      tracker.inventory.built = true;
    });
    await until(view => JSON.stringify(view) === JSON.stringify(desktop), 'the rebuild ended and Desktop shows Hands again');

    // Browser: the tracker does not run there, so the Hands tab stays away and Input lists Mouse and Keyboard, unchanged.
    await open('launcher');
    const browser = await until(view => !view.tabs.includes('hands') && view.label === '2 selected' && !view.disabled, 'Browser does not offer Hands');
    assert.deepEqual(browser.inputs, ['mouse', 'keyboard']);
    await rebuild(f.server, evaluate, async () => {
      const drawn = await whileRebuilding();
      await capture('browser-during-rebuild.png');
      assert.deepEqual(drawn, [browser], 'Browser shows neither a Hands tab nor Refreshing while the rebuild runs');
      tracker.inventory.built = true;
    });
    await sleep(500);
    assert.deepEqual(await shown(), browser, 'nor once it ended');
    for (const id of ['plain', 'launcher']) assert.deepEqual((await f.get(id)).manifest.inputs, ['mouse', 'keyboard', 'hand'], `${id} keeps its saved Input`);
  });
});

test('While plugins rebuild, the Hands page keeps its Skeleton provider, disabled and reading Refreshing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-rebuild' }), core = path.resolve(import.meta.dirname, '../../..'), port = await freePort();
  const tracker = await nativeTracker(core, workspace);
  const server = createServer({ repo: core, workspace, port });
  server.panel.nativeProviders = tracker.providers;
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const shown = `[document.querySelector('#hands-provider').value, ${PROVIDER_LABEL}.trim(), document.querySelector('#hands-provider').closest('.dropdown').querySelector('.dropdown-btn').disabled]`;
      const until = async (expected: unknown[], message: string) => {
        for (let i = 0; i < 200; i++) { if (JSON.stringify(await evaluate(shown)) === JSON.stringify(expected)) return; await sleep(50); }
        assert.fail(`${message}: ${JSON.stringify(await evaluate(shown))}`);
      };
      await navigate(`http://127.0.0.1:${port}/hands/`, `document.querySelector('#hands-provider')?.value === 'workspace:alpha/alpha'`);
      await until(['workspace:alpha/alpha', 'Tracker alpha', false], 'the chosen tracker is shown');
      const refreshing = ['workspace:alpha/alpha', 'Refreshing', true];
      // The tracker returns once the rebuild ends, then a later rebuild leaves it gone.
      for (const [after, settled] of [[true, 'Tracker alpha'], [false, 'Tracker alpha (unavailable)']] as const) {
        await rebuild(server, evaluate, async () => {
          tracker.inventory.built = false;
          server.hub.send('plugins-changed', {});
          await until(refreshing, 'the provider reads Refreshing while the rebuild runs');
          // The page reads its state every second: later reads made during the rebuild keep it so.
          await sleep(1500);
          assert.deepEqual(await evaluate(shown), refreshing, 'the provider is never called unavailable meanwhile');
          tracker.inventory.built = after;
        });
        await until(['workspace:alpha/alpha', settled, false], 'the rebuild ended and the provider was read again');
      }
      assert.deepEqual((await readHandsState(core, workspace)).provider, { owner: 'workspace:alpha', id: 'alpha' }, 'nothing else was chosen or saved');
    });
  } finally { await server.close(); }
});

test('While plugins rebuild, the Hands tab keeps the status of its preset\'s hand mesh, reading Refreshing, not Unavailable', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  // Viewer runs on Desktop with the native tracker. Metadata only: a workspace hand mesh plugin whose program a rebuild
  // writes again; nothing runs it.
  const f = await componentSettingsFixture(t, { plain: { name: 'Viewer' } }), server = f.server;
  f.server.panel.nativeProviders = (await nativeTracker(f.core, f.workspace)).providers;
  const plugin = path.join(f.workspace, 'plugins/surface'), program = path.join(plugin, 'runtime/worker.mjs');
  await fs.mkdir(path.dirname(program), { recursive: true });
  await fs.writeFile(program, 'throw Error("must not execute")');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Surface', type: 'plugin', version: '1.0.0',
    handMesh: { version: 2, id: 'surface', label: 'Surface', program: 'runtime/worker.mjs', args: [], capabilities: [], settingsVersion: 1, settings: [] } }));
  const request = async (route: string, method = 'GET', body?: unknown) => {
    const { status, json } = await f.request(method, route, body);
    assert.equal(status, 200, JSON.stringify(json)); return json;
  };
  {
    const presets = await request('/api/hands/presets');
    const presetId = (await request('/api/hands/presets', 'POST', { name: 'Meshed hands', revision: presets.revision })).selected;
    const mesh = await request(`/api/hands/postprocessing?presetId=${presetId}`);
    await request('/api/hands/postprocessing', 'PUT', { presetId, selected: { owner: 'workspace:surface', id: 'surface' }, enabled: true, values: {}, revision: mesh.revision, registryRevision: mesh.registryRevision });
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const realFetch = window.fetch;
        window.statusReads = 0;
        window.fetch = async (input, options) => {
          const response = await realFetch(input, options);
          if (new URL(input, location.href).pathname === '/api/hands/postprocessing' && (options?.method ?? 'GET') === 'GET') window.statusReads++;
          return response;
        };
      ` });
      const shown = async () => await evaluate(`document.querySelector('#component-settings [data-hands-preset-status]')?.textContent ?? null`) as string | null;
      const until = async (expected: string, message: string) => {
        for (let i = 0; i < 200; i++) { if (await shown() === expected) return; await sleep(50); }
        assert.fail(`${message}: ${await shown()}`);
      };
      await navigate(`${server.url}?project=plain`, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('.proj[data-id="plain"]')`);
      await evaluate(`document.querySelector('.proj[data-id="plain"]').click()`);
      await until('Ready', 'the mesh plugin is ready for the preset');
      // The mesh plugin returns once the rebuild ends, then a later rebuild leaves it gone.
      for (const [after, settled] of [[true, 'Ready'], [false, 'Unavailable']] as const) {
        await rebuild(server, evaluate, async () => {
          const reads = await evaluate('window.statusReads') as number, drawn: (string | null)[] = [];
          await fs.rm(program);
          // The page reads the preset's status every two seconds: one read, then another, made while the rebuild runs.
          for (let i = 0; i < 400 && await evaluate('window.statusReads') as number <= reads + 1; i++) { drawn.push(await shown()); await sleep(25); }
          for (let i = 0; i < 20; i++) { drawn.push(await shown()); await sleep(25); }
          assert.ok(await evaluate('window.statusReads') as number > reads + 1, 'the status was read while the rebuild ran');
          if (after) await captureSettings(send, evaluate, 'hands-status-during-rebuild.png', '#component-settings [data-hands-preset-status]');
          assert.deepEqual([...new Set(drawn)].filter(label => label !== 'Ready' && label !== 'Refreshing'), [], 'the status is never Unavailable meanwhile');
          assert.equal(drawn.at(-1), 'Refreshing', 'the status reads Refreshing while the rebuild runs');
          if (after) await fs.writeFile(program, 'throw Error("must not execute")');
        });
        await until(settled, 'the rebuild ended and the status was read again');
      }
    });
  }
});
