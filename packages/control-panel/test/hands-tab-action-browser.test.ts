import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('a tab action added or grown after mount makes the tabs compact instead of being pushed out', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'tab-action' });
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(server.url, `document.querySelectorAll('.nav-tabs .ds-tab').length >= 2`);
      const until = async (expression: string) => { for (let i = 0; i < 50; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      // Four labelled tabs exactly fill the bar; the action arrives after mount, as the preset menu does.
      // The bar is the one the page draws: the Hands tab strip component, not a hand-built stand-in.
      await evaluate(`Promise.all([import('/features/hands/hands-layout.js'), import('/features/hands/tabs.tsx'), import('/design-system/components/draw.tsx'), import('react')]).then(([{ mountTabOverflow }, { HandsTabs }, { drawInto }, { createElement }]) => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:20px;top:200px;margin:0;z-index:1000;box-sizing:border-box';
        document.body.append(host);
        drawInto(host, createElement(HandsTabs, { selected: 'post' }));
        const bar = host.querySelector('.hands-adjustment-tabs'); bar.id = 'proof-bar'; bar.style.margin = '0';
        host.style.width = Math.ceil(bar.scrollWidth) + 'px';
        mountTabOverflow(bar);
      })`);
      const state = `(() => { const bar = document.querySelector('#proof-bar'), b = bar.getBoundingClientRect(), a = bar.querySelector('.hands-tab-action')?.getBoundingClientRect();
        return { icons: 'iconTabs' in bar.dataset, inside: !a || a.right <= b.right + 0.5 }; })()`;
      await sleep(200);
      assert.deepEqual(await evaluate(state), { icons: false, inside: true }, 'labels stay while everything fits');
      await evaluate(`{ const slot = document.createElement('span'); slot.className = 'hands-tab-action ds-tab-action'; document.querySelector('#proof-bar').append(slot);
        setTimeout(() => { slot.innerHTML = '<button type="button" class="ds-icon-button" aria-label="Presets" data-no-tooltip>P</button>'; }, 150); }`);
      await until(`document.querySelector('#proof-bar .hands-tab-action button') && 'iconTabs' in document.querySelector('#proof-bar').dataset`);
      assert.deepEqual(await evaluate(state), { icons: true, inside: true }, 'the action stays inside the bar and tabs become icons');
    });
  } finally {
    await new Promise<void>(r => server.server.close(() => r())); server.server.closeAllConnections?.();
  }
});
