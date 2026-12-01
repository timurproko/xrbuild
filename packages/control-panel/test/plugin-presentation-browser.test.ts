import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';

test('Plugins omit empty Settings and render Debug through the manifest emoji path used by Hands', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: 60000,
}, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'plugin-presentation-'));
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`${panel.url}plugins/`, `!!document.querySelector('[data-plugin="bundled:debug"]')`);
      await evaluate(`document.querySelector('[data-plugin="bundled:debug"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('#plugin-detail .settings-owner-heading')`), false);
      const manifest = JSON.parse(await fs.readFile(path.join(repo, 'embedded/plugins/debug/xrb-plugin.json'), 'utf8'));
      assert.equal(manifest.glyph, '\u303d\ufe0f', 'the chosen zigzag requests emoji presentation');
      const glyph = await evaluate(`document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol-emoji.plugin-symbol-tinted').textContent`);
      assert.equal(glyph, manifest.glyph);
      assert.equal(await evaluate(`document.querySelector('.plugin-hero-icon .plugin-symbol-emoji.plugin-symbol-tinted').textContent`), glyph);
      assert.deepEqual(await evaluate(`[getComputedStyle(document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol-emoji')).fontSize,getComputedStyle(document.querySelector('.plugin-hero-icon .plugin-symbol-emoji')).fontSize]`), ['23px', '38px']);
      assert.equal(await evaluate(`!!document.querySelector('[data-plugin="bundled:debug"] svg, .plugin-hero-icon svg')`), false, 'no custom chart SVG remains');
      await evaluate(`document.querySelector('.xrb-product-menu').click()`);
      assert.equal(await evaluate(`document.querySelector('[data-navigation="debug"]').textContent`), 'Debug');
      assert.equal(await evaluate(`document.querySelector('[data-navigation="debug"]').childElementCount`), 0, 'Debug navigation is plain text, with no icon');
      const left = await evaluate(`['projects','hands','debug','plugins','settings'].map(id=>{const range=document.createRange();range.selectNodeContents(document.querySelector('[data-navigation="'+id+'"]'));return range.getBoundingClientRect().left})`);
      assert.equal(new Set(left).size, 1, 'Debug text aligns with the other page entries');
      await evaluate(`document.querySelector('.xrb-product-menu').click()`);
      assert.deepEqual(await evaluate(`(()=>{const debug=document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol-emoji');return [getComputedStyle(debug).filter,getComputedStyle(debug).fontFamily]})()`),
        await evaluate(`(()=>{const hands=document.querySelector('[data-plugin="bundled:input-hands"] .plugin-symbol-emoji');return [getComputedStyle(hands).filter,getComputedStyle(hands).fontFamily]})()`), 'Debug uses the same tint/font rendering as Hands');
      await evaluate(`document.querySelector('[data-plugin="bundled:publisher-webxr"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('#plugin-detail .settings-owner-heading')`), true, 'populated plugin settings remain');
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
