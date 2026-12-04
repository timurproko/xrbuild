import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('a tab action added or grown after mount makes the tabs compact instead of being pushed out', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'tab-action-'));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(server.url, `document.querySelectorAll('.nav-tabs .xrb-tab').length >= 2`);
      const until = async (expression: string) => { for (let i = 0; i < 50; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      // Four labelled tabs exactly fill the bar; the action arrives after mount, as the preset menu does.
      await evaluate(`import('/hands-layout.js').then(({ mountTabOverflow }) => {
        const bar = document.createElement('div'); bar.id = 'proof-bar'; bar.className = 'xrb-tabs'; bar.setAttribute('role', 'tablist');
        bar.style.cssText = 'position:fixed;left:20px;top:200px;margin:0;z-index:1000;box-sizing:border-box';
        bar.innerHTML = ['setup', 'geometry', 'appearance', 'post'].map((id, i) => '<button type="button" class="xrb-tab" role="tab" data-tab="' + id + '" aria-selected="' + (i === 3) + '">' + ['Setup', 'Transform', 'Display', 'Layers'][i] + '</button>').join('');
        document.body.append(bar);
        bar.style.width = Math.ceil(bar.scrollWidth) + 'px';
        mountTabOverflow(bar);
      })`);
      const state = `(() => { const bar = document.querySelector('#proof-bar'), b = bar.getBoundingClientRect(), a = bar.querySelector('.hands-tab-action')?.getBoundingClientRect();
        return { icons: 'iconTabs' in bar.dataset, inside: !a || a.right <= b.right + 0.5 }; })()`;
      await sleep(200);
      assert.deepEqual(await evaluate(state), { icons: false, inside: true }, 'labels stay while everything fits');
      await evaluate(`{ const slot = document.createElement('span'); slot.className = 'hands-tab-action xrb-tab-action'; document.querySelector('#proof-bar').append(slot);
        setTimeout(() => { slot.innerHTML = '<button type="button" class="xrb-icon-button" aria-label="Presets" data-no-tooltip>P</button>'; }, 150); }`);
      await until(`document.querySelector('#proof-bar .hands-tab-action button') && 'iconTabs' in document.querySelector('#proof-bar').dataset`);
      assert.deepEqual(await evaluate(state), { icons: true, inside: true }, 'the action stays inside the bar and tabs become icons');
    });
  } finally {
    await new Promise<void>(r => server.server.close(() => r())); server.server.closeAllConnections?.();
    await fs.rm(workspace, { recursive: true, force: true });
  }
});
