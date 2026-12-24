import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('delivered Hand, App and Render stamps preserve standards mode and quoted head attributes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'app-stamps' });
  const app = path.join(root, 'dist');
  await fs.mkdir(app);
  const rendering = { quality: 'high', ambientOcclusion: 'off', renderScale: 1 } as const;
  const start = '<script>globalThis.settingsAtStart = [globalThis.__APP_HAND_POLICY__, globalThis.__APP_SETTINGS__, globalThis.__APP_RENDERING__]</script>';
  const omitted = `<!doctype html><title>Fixture</title>${start}<p>Fixture</p>`;
  const quoted = `<!doctype html><html lang="en"><head data-test="a>b"><title>Fixture</title>${start}</head><body><p>Fixture</p></body></html>`;
  const commented = `<!-- leading comment with <head> -->\n${quoted}`;
  await withBrowser(async ({ navigate, evaluate }) => {
    for (const [name, html, attribute] of [['implicit', omitted, null], ['quoted', quoted, 'a>b'], ['comment', commented, 'a>b']] as const) {
      await fs.writeFile(path.join(app, 'index.html'), html);
      const folder = path.join(root, name, 'inputs');
      const closure = await resolvePackagerInputs({ app, runtimeDir: '', plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' },
        handPolicy: 'webxr', appSettings: { music: false }, rendering, projectName: 'Fixture', identity: {},
        workDir: path.dirname(folder), out: path.join(root, name, 'out'), log: () => {} }, false, folder);
      const staged = await stageResolvedInputs(closure, folder);
      const page = await fs.readFile(path.join(staged.app, 'index.html'), 'utf8');
      await navigate(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`, `document.querySelector('p')?.textContent === 'Fixture'`);
      assert.deepEqual(await evaluate(`[document.compatMode, document.head.getAttribute('data-test'), globalThis.settingsAtStart]`),
        ['CSS1Compat', attribute, ['webxr', { music: false }, rendering]], name);
    }
  });
});
