import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { SIGNATURE_SOURCE, STATE_CLASSES, signatureDifferences, type Signature } from './helpers/design-parity.ts';

// Intent: a Design library block page shows what the app draws. Each case reads one block in the running panel and in the
// library tile that stands for it, and compares their anatomy: the element kinds each draws and the styles that decide
// their look. A tile drawn by hand (such as the old Controller map with its LEFT CONTROLLER header) fails here with the
// kinds only one side draws, and so does a tile whose real component now draws something else.
test('Design library block pages draw the same anatomy as the app views they stand for', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 180000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'design-parity' });
  const dir = path.join(workspace, 'projects/Apps/headset-proof');
  await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  // The same actions as the library's controller sample (ui/gallery/fixtures/controllers-sample.ts).
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'], name: 'Headset proof', target: 'webxr', platform: 'headset',
    controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'reload', label: 'Reload', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' }] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>proof</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, { dir: repo, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] }, run: HEADSET_DECLARATION }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  try {
    server.panel.discoveryMaxAgeMs = Infinity;
    await server.panel.synchronizePluginServices(true);
    await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // A Headset Run names the Quest adb reports; both documents read the same connected Quest instead of this machine's.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const realFetch = window.fetch;
        window.fetch = (input, init) => String(input).startsWith('/api/headset/device')
          ? Promise.resolve(new Response(JSON.stringify({ tools: true, quest: { name: 'Quest 3', transport: 'usb' }, reason: null }), { headers: { 'content-type': 'application/json' } }))
          : realFetch(input, init);
      ` });
      const until = async (expression: string, failure = `never true: ${expression}`) => {
        for (let i = 0; i < 150; i++) { if (await evaluate(`Boolean(${expression})`)) return; await sleep(100); }
        assert.fail(failure);
      };
      // A block lays itself out by the width it gets (the controller map stacks and drops its lines when narrow, the Hands
      // tabs turn to icons), so the library's card or panel is given the app's width before it is read.
      const box = (root: string) => `(${root}).closest('.card, .hands-panel')`;
      const cardWidth = (root: string): Promise<number> => evaluate(`${box(root)}.getBoundingClientRect().width`);
      const signature = async (root: string, width?: number): Promise<Signature> => {
        await until(root, `${await evaluate('location.pathname + location.search')} draws no ${root}`);
        if (width) {
          await evaluate(`${box(root)}.style.width = '${width}px'`);
          await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
        }
        return evaluate(`(${SIGNATURE_SOURCE})(${root}, ${JSON.stringify(STATE_CLASSES)})`);
      };
      const fixture = async (name: string, state: string) => navigate(`${server.url}gallery/fixtures/${name}.html?state=${state}`, `document.documentElement.dataset.fixtureReady === 'true'`);
      const compare = (block: string, app: Signature, library: Signature, { shared = false } = {}) => {
        const lines = signatureDifferences(app, library).filter(line => !shared || line.startsWith('looks differ'));
        assert.deepEqual(lines, [], `${block}: the library tile and the app draw different anatomy\n  ${lines.join('\n  ')}`);
        assert.ok(Object.keys(app).length > 3, `${block}: the app block was read (${Object.keys(app).length} kinds)`);
      };

      // Apps > a headset app: the Run tab and the Display card's Controllers tab.
      const openHeadset = async () => {
        await navigate(server.url, `!!document.querySelector('button.proj[data-id="headset-proof"]')`);
        await evaluate(`document.querySelector('button.proj[data-id="headset-proof"]').click()`);
        await until(`document.querySelector('button.proj[data-id="headset-proof"]')?.getAttribute('aria-current') === 'true' && document.querySelector('.component-settings-card') && document.querySelector('.project-hero .headset-status')?.textContent.includes('Quest 3')`);
      };
      await openHeadset();
      const hero = `document.querySelector('.project-hero')`;
      const appRun = await signature(hero), heroWidth = await cardWidth(hero);
      await evaluate(`document.querySelector('.component-settings-card .settings-section-tabs [role=tab][data-tab="controllers"]').click()`);
      const controllers = `document.querySelector('[data-settings-section="controllers"]')`;
      const shownHand = `[...document.querySelectorAll('[data-controller-settings][data-controller-hand]')].filter(e => e.getClientRects().length).map(e => e.dataset.controllerHand).join()`;
      await until(`${shownHand} === 'left'`);
      const appLeft = await signature(controllers), controllersWidth = await cardWidth(controllers);
      await evaluate(`[...${controllers}.querySelectorAll('.xrb-secondary-tabs [role=tab]')].find(e => e.textContent === 'Right').click()`);
      await until(`${shownHand} === 'right'`);
      const appRight = await signature(controllers);

      await fixture('workflow-card', 'run-headset');
      await until(`document.querySelector('.project-hero .headset-status')?.textContent.includes('Quest 3')`);
      compare('Workflow card, Headset Run', appRun, await signature(hero, heroWidth));
      await fixture('controller-map', 'left');
      compare('Controller map, Left', appLeft, await signature(controllers, controllersWidth));
      await fixture('controller-map', 'right');
      compare('Controller map, Right', appRight, await signature(controllers, controllersWidth));

      // Hands: the side panel with its tab strip and presets button.
      await navigate(`${server.url}hands/`, `!!document.querySelector('.hands-adjustment-tabs [role=tab]')`);
      const panel = `document.querySelector('.hands-panel')`;
      await until(`document.querySelector('.hands-adjustment-tabs .hands-presets button')`);
      const appHands = await signature(panel), panelWidth = await cardWidth(panel);
      await fixture('hands-panel', 'setup');
      compare('Hands panel', appHands, await signature(panel, panelWidth));

      // Settings: a plugin's card. Its fields are that plugin's own, so only the kinds both draw are compared.
      const owner = 'bundled:input-hands';
      await navigate(`${server.url}settings/?module=${encodeURIComponent(owner)}`, `!!document.querySelector('.settings-plugin-card[data-settings-owner="${owner}"]')`);
      const appCard = await signature(`document.querySelector('.settings-plugin-card[data-settings-owner="${owner}"]')`);
      await fixture('plugin-card', 'enabled');
      const libraryCard = await signature(`document.querySelector('.settings-plugin-card')`);
      compare('Plugin card', appCard, libraryCard, { shared: true });
      for (const kind of ['div.card.settings-plugin-card > div.settings-owner-heading.xrb-card-heading', 'div.card.settings-plugin-card > form.settings-card-fields'])
        assert.ok(appCard[kind] && libraryCard[kind], `Plugin card: both draw ${kind}`);
    });
  } finally {
    await server.close();
  }
});
