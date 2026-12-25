import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO, PANEL_DIR } from '../src/env.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const pages = [['hands', 'Hands', 'input-hands'], ['debug', 'Debug', 'debug']] as const;

test('Hands and Debug shell identities use their existing public plugin glyphs and shared favicon helper', async () => {
  for (const [page, title, plugin] of pages) {
    const html = await fs.readFile(path.join(PANEL_DIR, 'ui/pages', `${page}.html`), 'utf8');
    const manifest = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/plugins', plugin, 'xrb-plugin.json'), 'utf8'));
    assert.ok(html.includes(`data-page-product="${title}" data-page-glyph="${manifest.glyph}"`));
    assert.match(html, /type="module" src="\/features\/shell\/page-identity.js"/);
  }
  const client = await fs.readFile(path.join(PANEL_DIR, 'ui/features/shell/page-identity.js'), 'utf8');
  assert.match(client, /import \{ setPageIdentity \} from '\.\.\/\.\.\/design-system\/design-system.js'/);
});

test('Hands and Debug browser favicons match their plugin glyphs and track light, dark and system themes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'page-identity' });
  const panel = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: true });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    for (const [page, title, plugin] of pages) {
      const manifest = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/plugins', plugin, 'xrb-plugin.json'), 'utf8'));
      await navigate(new URL(`/${page}/`, panel.url).href, `!!document.querySelector('link[rel="icon"]')`, { loading: true });
      let previous = '';
      for (const theme of ['light', 'dark']) {
        await evaluate(`window.xrbTheme.set(${JSON.stringify(theme)})`);
        const state = await evaluate(`({title:document.title,href:document.querySelector('link[rel="icon"]').href,filter:getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-filter').trim(),count:document.querySelectorAll('link[rel="icon"]').length})`);
        assert.equal(state.title, `XR Build · ${title}`);
        assert.ok(decodeURIComponent(state.href).includes(manifest.glyph));
        assert.ok(decodeURIComponent(state.href).includes(`filter:${state.filter}`));
        assert.equal(state.count, 1);
        if (previous) assert.notEqual(state.href, previous, 'favicon updates immediately with the theme');
        previous = state.href;
      }
      await evaluate(`window.xrbTheme.set('system')`);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
      const systemIcon = `matchMedia('(prefers-color-scheme: dark)').matches && decodeURIComponent(document.querySelector('link[rel="icon"]').href).includes('filter:'+getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-filter').trim())`;
      for (let i = 0; i < 120 && !await evaluate(systemIcon); i++) await evaluate('new Promise(requestAnimationFrame)');
      assert.equal(await evaluate(systemIcon), true, `${page}: the favicon follows the system theme`);
    }
  });
});
