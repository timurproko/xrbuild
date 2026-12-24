import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (evaluate, expression, tries = 300) => {
  for (let i = 0; i < tries; i++) { if (await evaluate(expression)) return; await sleep(20); }
  assert.fail(expression);
};

test('Plugins omit empty Settings and render Debug through the manifest emoji path used by Hands', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000,
}, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'plugin-presentation' });
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      // The page menu is drawn before /api/navigation answers, and that answer lists Debug only after the server has
      // loaded the Debug plugin, which on a loaded runner can finish after the plugin list has drawn.
      await navigate(`${panel.url}plugins/`, `!!document.querySelector('[data-plugin="bundled:debug"]') && !!document.querySelector('[data-navigation="debug"]')`);
      await evaluate(`document.querySelector('[data-plugin="bundled:debug"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('#plugin-detail .settings-owner-heading')`), false);
      const manifest = JSON.parse(await fs.readFile(path.join(repo, 'embedded/plugins/debug/xrb-plugin.json'), 'utf8'));
      assert.equal(manifest.glyph, '\u303d\ufe0f', 'the chosen zigzag requests emoji presentation');
      const glyph = await evaluate(`document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol-emoji.plugin-symbol-tinted').textContent`);
      assert.equal(glyph, manifest.glyph);
      assert.equal(await evaluate(`document.querySelector('.plugin-hero-icon .plugin-symbol-emoji.plugin-symbol-tinted').textContent`), glyph);
      assert.deepEqual(await evaluate(`[getComputedStyle(document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol-emoji')).fontSize,getComputedStyle(document.querySelector('.plugin-hero-icon .plugin-symbol-emoji')).fontSize]`), ['24px', '38px']);
      assert.equal(await evaluate(`!!document.querySelector('[data-plugin="bundled:debug"] svg, .plugin-hero-icon svg')`), false, 'no custom chart SVG remains');
      await evaluate(`document.querySelector('.ds-product-menu').click()`);
      await until(evaluate, `!!document.querySelector('[data-navigation="debug"]')`);
      assert.equal(await evaluate(`document.querySelector('[data-navigation="debug"]').textContent`), 'Debug');
      assert.equal(await evaluate(`document.querySelector('[data-navigation="debug"]').childElementCount`), 0, 'Debug navigation is plain text, with no icon');
      const left = await evaluate(`['projects','hands','debug','plugins','settings'].map(id=>{const range=document.createRange();range.selectNodeContents(document.querySelector('[data-navigation="'+id+'"]'));return range.getBoundingClientRect().left})`);
      assert.equal(new Set(left).size, 1, 'Debug text aligns with the other page entries');
      await evaluate(`document.querySelector('.ds-product-menu').click()`);
      assert.deepEqual(await evaluate(`(()=>{const debug=document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol-emoji');return [getComputedStyle(debug).filter,getComputedStyle(debug).fontFamily]})()`),
        await evaluate(`(()=>{const hands=document.querySelector('[data-plugin="bundled:input-hands"] .plugin-symbol-emoji');return [getComputedStyle(hands).filter,getComputedStyle(hands).fontFamily]})()`), 'Debug uses the same tint/font rendering as Hands');
      await evaluate(`document.querySelector('[data-plugin="bundled:publisher-webxr"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('#plugin-detail .settings-owner-heading')`), true, 'populated plugin settings remain');

      const order = () => evaluate(`[...document.querySelectorAll('#plugin-nav [data-plugin]')].map(row => [row.querySelector('.meta').textContent, row.querySelector('.name').textContent])`) as Promise<[string, string][]>;
      const byType = await order();
      assert.deepEqual(byType, [...byType].sort(([a, x], [b, y]) => a.localeCompare(b) || x.localeCompare(y)));
      await evaluate(`window.detail = document.querySelector('#plugin-detail .settings-owner-heading'); document.querySelector('#plugin-sort').click()`);
      assert.equal(await evaluate(`document.activeElement.dataset.sort`), 'type');
      await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); document.activeElement.click()`);
      assert.equal(await evaluate(`document.activeElement.id === 'plugin-sort' && window.detail.isConnected`), true);
      const byName = [...byType].sort((a, b) => a[1].localeCompare(b[1]));
      assert.notDeepEqual(byName, byType);
      assert.deepEqual(await order(), byName);
      await navigate(`${panel.url}plugins/`, `!!document.querySelector('[data-plugin="bundled:debug"]')`);
      assert.deepEqual(await order(), byName);
      await evaluate(`document.querySelector('#plugin-sort').click()`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#plugin-sort-menu [role=menuitemradio][aria-checked=true]')].map(item => item.dataset.sort)`), ['name']);
    });
  } finally { await panel.close(); }
});
