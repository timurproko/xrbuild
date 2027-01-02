import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsRead } from './run-settings.client.ts';

// The requested Display behavior covers provider discovery as well as saved settings.
test('Display waits for provider inventory before deciding a saved display is unavailable', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { plain: { name: 'Viewer', display: 'stereo-panel' } });
  server.panel.nativeProviders = async () => ({ providers: [{ name: 'stereo-panel', role: 'display', builtin: false, path: null, version: '1', description: 'Display' }], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      let pluginReads = 0;
      window.fetch = async (input, options) => {
        const path = new URL(input, location.href).pathname;
        if (path !== '/api/plugins') return realFetch(input, options);
        const number = ++pluginReads;
        window.pluginReads = pluginReads;
        const response = await realFetch(input, options);
        if (number === 1) await new Promise(resolve => { window.releaseProviderInventory = resolve; });
        return response;
      };
    ` });
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${message}: ${JSON.stringify(await evaluate(`({ reads: window.pluginReads, held: !!window.releaseProviderInventory, button: ${button}?.textContent, settings: ${runSettingsRead('plain')} })`))}`);
    };
    const button = `document.querySelector('#component-settings[data-dropdown-scope="plain:host:"] [name="display"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('.proj[data-id="plain"]')`);
    await evaluate(`document.querySelector('.proj[data-id="plain"]').click()`);
    await until(`!!window.releaseProviderInventory && !!${button} && ${runSettingsRead('plain')}`, 'the later provider inventory is held while saved settings resolve');
    const capture = async (name: string) => {
      if (!process.env.XRB_PROOF_DIR) return;
      await mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(process.env.XRB_PROOF_DIR, name), Buffer.from(data, 'base64'));
    };
    assert.deepEqual(await evaluate(`[${button}.textContent.trim(), ${button}.disabled, ${button}.getAttribute('aria-busy')]`), ['Refreshing', true, 'true']);
    await capture('display-refreshing.png');
    await evaluate('window.releaseProviderInventory()');
    await until(`${button}?.textContent.trim() === 'stereo-panel' && !${button}.disabled`, 'the connected provider appears after inventory resolves');
    await capture('display-resolved.png');
  });
});

// A provider missing only because plugins rebuild is not called unavailable, and returns by itself.
test('Output reads Refreshing for a saved provider missing while plugins rebuild, then shows it again or as not available', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { server } = await componentSettingsFixture(t, { plain: { name: 'Viewer', display: 'stereo-panel' } });
  const provider = { name: 'stereo-panel', role: 'display' as const, builtin: false, path: null, version: '1', description: 'Display' };
  let providers = [provider];
  server.panel.nativeProviders = async () => ({ providers, error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const button = `document.querySelector('#component-settings[data-dropdown-scope="plain:host:"] [name="display"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${message}: ${JSON.stringify(await evaluate(`[${button}?.textContent.trim(), ${button}?.disabled]`))}`);
    };
    const capture = async (name: string) => {
      if (!process.env.XRB_PROOF_DIR) return;
      await mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(process.env.XRB_PROOF_DIR, name), Buffer.from(data, 'base64'));
    };
    const shows = (label: string) => `${button}?.textContent.trim() === ${JSON.stringify(label)} && !${button}.disabled`;
    await navigate(`${server.url}?project=launcher`, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('.proj[data-id="plain"]')`);
    await evaluate(`document.querySelector('.proj[data-id="plain"]').click()`);
    await until(shows('stereo-panel'), 'Output shows the saved provider');
    const rebuild = async (after: typeof providers, settled: string, shot: string) => {
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      const job = server.panel.jobs.start('host-rebuild', null, 'Fixture Rebuild', () => held);
      try {
        await until(`[...document.xrbConsole.jobs.values()].some(job => job.kind === 'host-rebuild' && job.state === 'running')`, 'the page sees the rebuild');
        // The plugin list read while the rebuild runs lacks the provider being rebuilt.
        providers = [];
        server.hub.send('plugins-changed', {});
        await until(`${button}?.textContent.trim() === 'Refreshing' && ${button}.disabled`, 'Output reads Refreshing while the rebuild runs');
        await sleep(500);
        assert.deepEqual(await evaluate(`[${button}.textContent.trim(), ${button}.disabled]`), ['Refreshing', true], 'Output never reads not available meanwhile');
        await capture(shot);
        providers = after;
      } finally { release(); await server.panel.jobs.wait(job); }
      await until(shows(settled), 'the rebuild ended and the plugins were read again');
    };
    await rebuild([provider], 'stereo-panel', 'output-refreshing-during-rebuild.png');
    await rebuild([], 'stereo-panel (not available)', 'output-refreshing-before-gone.png');
    await capture('output-not-available-after-rebuild.png');
  });
});
