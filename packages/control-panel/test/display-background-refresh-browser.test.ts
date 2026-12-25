import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Captain's report: Display flashes a disabled "Refreshing" on its own, with nothing rebuilt or asked for.
// The panel's background reads (host poll every 30 s, monitor re-read after 5 minutes) must keep the shown list.
test('Display never shows Refreshing during the panel\'s own background reads', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { plain: { name: 'Viewer', display: 'primary' } });
  const owner = `document.querySelector('#component-settings[data-dropdown-scope="plain:host:"]')?.querySelector('[name="display"]')?.closest('.dropdown')`;
  const button = `${owner}?.querySelector('.dropdown-btn')`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      // Timers of 30 s or more run 300 times faster so the panel's own polls happen within the test.
      const realSetInterval = window.setInterval;
      window.setInterval = (fn, ms, ...rest) => realSetInterval(fn, ms >= 30000 ? ms / 300 : ms, ...rest);
      const realNow = Date.now;
      window.clockSkew = 0;
      Date.now = () => realNow() + window.clockSkew;
      window.holdReads = false;
      window.reads = { monitors: 0, plugins: 0, host: 0 };
      const realFetch = window.fetch;
      window.fetch = async (input, options) => {
        const path = new URL(input, location.href).pathname;
        const key = { '/api/monitors': 'monitors', '/api/plugins': 'plugins', '/api/host': 'host' }[path];
        if (key && window.holdReads) window.reads[key]++;
        const response = await realFetch(input, options);
        if (key && window.holdReads) await new Promise(resolve => setTimeout(resolve, 150));
        return response;
      };
      window.refreshingSeen = 0;
      new MutationObserver(() => {
        if (window.holdReads && [...document.querySelectorAll('.dropdown-btn')].some(b => b.textContent.trim() === 'Refreshing')) window.refreshingSeen++;
      }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    ` });
    await navigate(`${server.url}?project=launcher`, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('.proj[data-id="plain"]')`);
    await evaluate(`document.querySelector('.proj[data-id="plain"]').click()`);
    for (let i = 0; i < 160; i++) { if (await evaluate(`!!${button} && ${button}.textContent.trim() !== 'Refreshing'`)) break; await sleep(50); }
    await evaluate(`window.clockSkew = 6 * 60_000; window.holdReads = true`);
    for (let i = 0; i < 100; i++) {
      const reads = await evaluate(`window.reads`);
      if (reads.monitors > 0 && reads.plugins > 0) break;
      await sleep(50);
    }
    await sleep(1000);
    const seen = await evaluate(`({ reads: window.reads, refreshing: window.refreshingSeen })`);
    assert.ok(seen.reads.monitors > 0 && seen.reads.plugins > 0, `background reads happened: ${JSON.stringify(seen.reads)}`);
    assert.equal(seen.refreshing, 0, 'Display stayed on its list during background reads');
  });
});

// XR2-680: Output greyed to Refreshing on the panel's own plugin, project and hand preset events, not only on its timers.
test('Display keeps its list when the panel announces changed plugins, projects or hand presets', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { plain: { name: 'Viewer', display: 'primary' } });
  const owner = `document.querySelector('#component-settings[data-dropdown-scope="plain:host:"]')?.querySelector('[name="display"]')?.closest('.dropdown')`;
  const button = `${owner}?.querySelector('.dropdown-btn')`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.watching = false; window.pluginReads = 0; window.refreshingSeen = 0;
      const realFetch = window.fetch;
      window.fetch = async (input, options) => {
        const response = await realFetch(input, options);
        if (window.watching && new URL(input, location.href).pathname === '/api/plugins') { window.pluginReads++; await new Promise(resolve => setTimeout(resolve, 150)); }
        return response;
      };
      new MutationObserver(() => {
        if (window.watching && [...document.querySelectorAll('.dropdown-btn')].some(b => b.textContent.trim() === 'Refreshing')) window.refreshingSeen++;
      }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    ` });
    await navigate(`${server.url}?project=launcher`, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('.proj[data-id="plain"]')`);
    await evaluate(`document.querySelector('.proj[data-id="plain"]').click()`);
    for (let i = 0; i < 160; i++) { if (await evaluate(`!!${button} && ${button}.textContent.trim() !== 'Refreshing'`)) break; await sleep(50); }
    await evaluate(`window.watching = true`);
    for (const event of ['plugins-changed', 'projects-changed', 'hands-changed']) {
      const before = await evaluate(`window.pluginReads`);
      server.hub.send(event, {});
      for (let i = 0; i < 100; i++) { if (await evaluate(`window.pluginReads`) > before) break; await sleep(50); }
      assert.ok(await evaluate(`window.pluginReads`) > before, `${event} re-read the plugins`);
    }
    await sleep(400);
    assert.equal(await evaluate(`window.refreshingSeen`), 0, 'Display stayed on its list through the events');
  });
});
