import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';

test('Plugins omit empty Settings and share the Debug chart across list, header and navigation', {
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
      const glyph = await evaluate(`document.querySelector('[data-plugin="bundled:debug"] .plugin-symbol svg').outerHTML`);
      assert.match(glyph, /M2 2v12h12M4 10l3-4 3 2 4-5/);
      assert.equal(await evaluate(`document.querySelector('.plugin-hero-icon .plugin-symbol svg').outerHTML`), glyph);
      assert.equal(await evaluate(`document.querySelector('[data-navigation="debug"] .xrb-navigation-glyph svg').outerHTML`), glyph);
      await evaluate(`document.querySelector('[data-plugin="bundled:publisher-webxr"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('#plugin-detail .settings-owner-heading')`), true, 'populated plugin settings remain');
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
