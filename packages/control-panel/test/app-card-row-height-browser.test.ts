// The owner asked that a labeled row on the app card take one height whatever control it holds, so Build's button sits
// where Publish's does when both tabs show two rows, on every platform, with the Embedded pill still centred on its row;
// and, after seeing the card jump by a pixel or two between Build and Publish on a scaled screen, that the second row,
// the button and the card's bottom edge keep their place at a fractional display scale too.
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
// At 125% and 150% the browser draws a 1px border as one whole screen pixel, so a control held to a fixed height and one
// built from its text line, padding and border come out a fraction of a pixel apart. Only a browser started at that scale
// draws borders so; an emulated scale reports the ratio but lays borders out as at 100%.
const SCALES = [1, 1.25, 1.5];

test('the app card rows, button and bottom edge sit at one place on Build and Publish, on every platform and display scale', { skip: !process.env.XRB_TEST_BROWSER, timeout: SCALES.length * (BROWSER_STARTUP_MS + 30000) }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'app-card-rows' });
  const project = path.join(workspace, 'projects/Apps/rows');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Rows', kind: 'app', entry: 'dist', display: 'desktop', inputs: [],
    publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'rows' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Rows</title>');
  for (const scale of SCALES) {
    const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
    const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
    // A panel of its own for each browser, so a save the last browser left unanswered as it closed holds nothing up.
    const server = createServer({ repo, workspace, port });
    server.panel.packagers = { found: [{ dir: repo, packager }, ...(['station', 'headset'] as const).map(name => ({ dir: repo, packager: {
      ...packager, name, label: name === 'station' ? 'Station' : 'Headset', target: name === 'headset' ? 'webxr' as const : 'host' as const, standalone: false, validate: () => [],
    } }))], problems: [] };
    // A publisher with releases gives Publish its second row, Live and Next version. Not yet published, Publish lists
    // nothing under its button, as Build lists no builds, so the two cards end at the same place.
    const publisher: any = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
      status: async () => ({ state: 'unpublished' }), publish: async () => ({}), unpublish: async () => ({}),
      releases: { catalog: async () => ({ revision: 'r1', releases: [] }), publish: async () => ({}), activate: async () => ({}), delete: async () => ({}) } };
    server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
    await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
    try {
      await withBrowser(async ({ navigate, evaluate, send }) => {
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 0, mobile: false });
        const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
        // A tab switch eases the card's height; the rows are read once no finite animation in the card is still running.
        const still = `${CARD}.getAnimations({ subtree: true }).every(a => a.effect.getTiming().iterations === Infinity || a.playState !== 'running')`;
        const open = async (surface: string, ready: string) => {
          await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
          await until(`document.querySelector('[data-surface="${surface}"]').getAttribute('aria-selected') === 'true' && ${ready} && ${still}`);
          await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
        };
        // Read from the card's top: the second row (Package title and version on Build, Live and Next version on Publish),
        // the action button, and the card's bottom edge.
        const places = (secondRow: string) => evaluate(`(() => { const card = ${CARD}.getBoundingClientRect(), from = e => e.getBoundingClientRect().top - card.top;
          return { 'second row': from(document.querySelector('${secondRow}')), button: from(${ACTION}), 'bottom edge': card.bottom - card.top }; })()`) as Promise<Record<string, number>>;
        await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
        assert.equal(await evaluate('devicePixelRatio'), scale);
        await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Rows')?.click()`);
        await evaluate(`document.fonts.ready`);
        for (const [name, choice] of [['Station', 'host:station'], ['Desktop', 'host:'], ['Headset', 'webxr:headset']]) {
          const option = `document.querySelector('.platform-options [data-choice="${choice}"]')`;
          await open('build', `!!${option}`);
          if (await evaluate(`${option}.getAttribute('aria-pressed') !== 'true'`)) await evaluate(`${option}.click()`);
          await open('build', `${option}.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#build-settings .package-inline') && !!${ACTION}`);
          const build = await places('#build-settings .package-inline');
          const pill = await evaluate(`(() => { const centre = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
            return centre(document.querySelector('button#act-embed')) - centre(document.querySelector('.platform-options')); })()`) as number;
          await open('publish', `!!document.querySelector('.publication-config') && !!document.querySelector('.publication-version') && !!${ACTION}`);
          const publish = await places('.publication-version');
          // Chrome lays boxes out in 1/64 px steps: an input's line height rounds up where a button's rounds down, so the
          // two may differ by one step, far below a screen pixel.
          for (const place of Object.keys(build)) {
            assert.ok(Math.abs(build[place] - publish[place]) < 0.05,
              `${name} at ${scale * 100}%: Build's ${place} is ${build[place].toFixed(3)} px below the card top and Publish's ${publish[place].toFixed(3)} px`);
          }
          assert.ok(Math.abs(pill) < 0.05, `${name} at ${scale * 100}%: the Embedded pill's centre is ${pill.toFixed(3)} px off the Platform tabs' centre`);
        }
      }, { deviceScaleFactor: scale });
    } finally { await server.close(); }
  }
});
