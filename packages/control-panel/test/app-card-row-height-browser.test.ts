// The owner asked that a labeled row on the app card take one height whatever control it holds, so Build's button sits
// where Publish's does when both tabs show two rows, on every platform, with the Embedded pill still centred on its row.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

const CARD = `document.querySelector('[data-surface="build"]').closest('.ds-card, .card')`;
// Build: Platform, then Package title and version. Publish with a versioned publisher: Publisher and App slug, then
// Live and Next version. Each tab's action is its card's only shown action button.
const ACTION = `[...${CARD}.querySelectorAll('button[id^="act-"]:not(#act-embed)')].find(b => b.getClientRects().length)`;

test('the app card button sits at one place on Build and Publish when both show two rows, on every platform', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'app-card-rows' });
  const project = path.join(workspace, 'projects/Apps/rows');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Rows', kind: 'app', entry: 'dist', display: 'desktop', inputs: [],
    publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'rows' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Rows</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, ...(['station', 'headset'] as const).map(name => ({ dir: repo, packager: {
    ...packager, name, label: name === 'station' ? 'Station' : 'Headset', target: name === 'headset' ? 'webxr' as const : 'host' as const, standalone: false, validate: () => [],
  } }))], problems: [] };
  // A publisher with releases gives Publish its second row, Live and Next version.
  const publisher: any = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'published', deployedSlug: 'rows', selectedUrl: 'https://example.test/apps/rows/' }), publish: async () => ({}), unpublish: async () => ({}),
    releases: { catalog: async () => ({ revision: 'r1', releases: [] }), publish: async () => ({}), activate: async () => ({}), delete: async () => ({}) } };
  server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
      // A tab switch eases the card's height; the rows are read once no finite animation in the card is still running.
      const still = `${CARD}.getAnimations({ subtree: true }).every(a => a.effect.getTiming().iterations === Infinity || a.playState !== 'running')`;
      const top = (selector: string) => `(() => { const e = ${selector}; return e ? e.getBoundingClientRect().top - ${CARD}.getBoundingClientRect().top : null; })()`;
      const open = async (surface: string, ready: string) => {
        await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
        await until(`document.querySelector('[data-surface="${surface}"]').getAttribute('aria-selected') === 'true' && ${ready} && ${still}`);
        await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Rows')?.click()`);
      await evaluate(`document.fonts.ready`);
      for (const [name, choice] of [['Station', 'host:station'], ['Desktop', 'host:'], ['Headset', 'webxr:headset']]) {
        const option = `document.querySelector('.platform-options [data-choice="${choice}"]')`;
        await open('build', `!!${option}`);
        if (await evaluate(`${option}.getAttribute('aria-pressed') !== 'true'`)) await evaluate(`${option}.click()`);
        await open('build', `${option}.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#build-settings .package-inline') && !!${ACTION}`);
        const build = await evaluate(top(ACTION)) as number;
        const pill = await evaluate(`(() => { const centre = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
          return centre(document.querySelector('button#act-embed')) - centre(document.querySelector('.platform-options')); })()`) as number;
        await open('publish', `!!document.querySelector('.publication-config') && !!document.querySelector('.publication-version') && !!${ACTION}`);
        const publish = await evaluate(top(ACTION)) as number;
        // Chrome lays boxes out in 1/64 px steps: an input's line height rounds up where the field height token rounds
        // down, so the two may differ by one step, far below a screen pixel.
        assert.ok(Math.abs(build - publish) < 0.05, `${name}: Build's button is ${build.toFixed(2)} px below the card top and Publish's ${publish.toFixed(2)} px`);
        assert.ok(Math.abs(pill) < 0.05, `${name}: the Embedded pill's centre is ${pill.toFixed(2)} px off the Platform tabs' centre`);
      }
    });
  } finally { await server.close(); }
});
