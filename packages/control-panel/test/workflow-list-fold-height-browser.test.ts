// The owner asked that every block on Apps grows and shrinks with the same animation: folding or unfolding the Builds list
// on Build or the Live list on Publish with its chevron eases the app card's own height the way its tab switches do, so
// the Runtime card below follows its edge, instead of the card jumping inside an easing column.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const CARD = '.project-hero', BELOW = '.component-settings-card';
const LISTS = [
  { tab: 'build', chevron: 'builds', list: '#packages' },
  { tab: 'publish', chevron: 'live', list: '#publication-live-list' },
] as const;

// Every size the card is laid out at before a paint, with the gap to the Runtime card under it: a ResizeObserver runs
// after frame callbacks and before the paint, so a size shown for even one frame is in the list.
const record = `(() => {
  const card = document.querySelector('${CARD}');
  window.cardSizes = [];
  window.cardSizeObserver?.disconnect();
  window.cardSizeObserver = new ResizeObserver(() => {
    const box = card.getBoundingClientRect();
    window.cardSizes.push({ height: box.height, gap: document.querySelector('${BELOW}').getBoundingClientRect().top - box.bottom, transition: card.style.transition });
  });
  window.cardSizeObserver.observe(card);
})()`;
const settled = (list: string) => `new Promise(resolve => {
  const card = document.querySelector('${CARD}'), column = document.querySelector('#project-content');
  const wait = () => card.hasAttribute('data-ds-height-animating') || column.hasAttribute('data-ds-height-animating') ? requestAnimationFrame(wait)
    : resolve({ height: card.getBoundingClientRect().height, folded: document.querySelector('${list}').hidden, inlineHeight: card.style.height, overflow: card.style.overflow, sizes: window.cardSizes });
  requestAnimationFrame(() => requestAnimationFrame(wait));
})`;

test('folding and unfolding the Builds and Live lists eases the app card like its tab switches', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90_000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'workflow-list-fold' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'alpha', id: '66666666-6666-4666-8666-666666666666', slug: 'sample' }, plugins: { station: { id: 'com.example.sample' } } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  onTeardown(t, () => panel.close());
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  // Three publishers where the app is live and three Station builds, so each list has rows to fold.
  const publishedMs = Date.now() - 2 * 3600_000;
  const publisher = (name: string) => {
    const url = `https://${name}.example.test/apps/sample/`;
    return { dir: workspace, publisher: { name, origin: new URL(url).origin, routePrefix: 'apps', validate: () => [],
      status: async () => ({ state: 'published', selectedUrl: url, deployedSlug: 'sample', deployedUrl: url, publishedMs }),
      publish: async () => ({}), unpublish: async () => ({}) } };
  };
  panel.panel.publishers = { found: ['alpha', 'beta', 'gamma'].map(publisher), problems: [] } as any;
  panel.panel.packagers = { found: [{ dir: workspace, packager: { name: 'station', label: 'Station', needs: { built: true },
    identityFields: [{ key: 'id', label: 'Id', kind: 'text', required: true }], validate: () => [], build: async () => { throw new Error('fixture: no build'); } } as any }], problems: [] };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));

  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Tall enough that the cards stay in view, so the page never scrolls under the pointer.
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false });
    const motion = (value: string) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      window.fetch = (url, options) => new URL(String(url), location.href).pathname === '/api/packages' && (options?.method ?? 'GET') === 'GET'
        ? Promise.resolve(new Response(JSON.stringify({ packages: ['0.1.7', '0.1.6', '0.1.5'].map(version => ({ channel: 'station', id: 'com.example.sample', file: 'Sample.zip', folder: version, version, sizeBytes: 1850000000 })) }), { headers: { 'content-type': 'application/json' } }))
        : realFetch(url, options);
    ` });
    const until = async (expression: string) => {
      for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${await evaluate(`document.querySelector('#detail')?.innerText.slice(0, 400)`)}`);
    };
    const tab = (surface: string) => `document.querySelector('${CARD} [data-surface="${surface}"]')`;
    await navigate(panel.url, `!!document.querySelector('[data-id="sample"]') && !document.body.classList.contains('workspace-pending')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await until(`${tab('display')}?.getAttribute('aria-selected') === 'true' && !!document.querySelector('${BELOW}')`);
    await sleep(500);

    // The app card's own tab switch, Run to Build: the animation a fold must use.
    await motion('no-preference');
    const transition = await evaluate(`new Promise(resolve => {
      const column = document.querySelector('#project-content');
      ${tab('build')}.click();
      const read = frames => column.hasAttribute('data-ds-height-animating') && column.style.transition.startsWith('height') ? resolve(column.style.transition)
        : frames ? requestAnimationFrame(() => read(frames - 1)) : resolve(null);
      requestAnimationFrame(() => read(10));
    })`);
    assert.match(String(transition), /^height \d+ms /, 'the app card\'s tab switch eases its height');

    const press = async (chevron: string) => {
      const { x, y } = await evaluate(`(() => { const box = document.querySelector('${CARD} [data-collapse="${chevron}"]').getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    for (const { tab: surface, chevron, list } of LISTS) {
      await evaluate(`${tab(surface)}.click()`);
      await until(`${tab(surface)}.getAttribute('aria-selected') === 'true' && document.querySelectorAll('${list} .item').length === 3 && !document.querySelector('${list}').hidden`);
      await evaluate(settled(list));
      await sleep(300);

      // The card's resting height with the list open and folded, with no motion, so each eased fold has a known end.
      await motion('reduce');
      const open = (await evaluate(settled(list))).height;
      await press(chevron);
      await until(`document.querySelector('${list}').hidden`);
      await sleep(300);
      const folded = (await evaluate(settled(list))).height;
      await press(chevron);
      await until(`!document.querySelector('${list}').hidden`);
      await sleep(300);
      const resting = { open, folded };
      assert.ok(open - folded > 40, `${chevron}: the card is shorter with the list folded, so the fold has a height to ease: ${JSON.stringify(resting)}`);
      await motion('no-preference');

      for (const [from, to, label] of [['open', 'folded', 'fold'], ['folded', 'open', 'unfold']] as const) {
        await evaluate(record);
        await press(chevron);
        const result = await evaluate(settled(list));
        const heights = result.sizes.map((size: any) => size.height), start = resting[from], end = resting[to];
        assert.equal(result.folded, to === 'folded');
        const between = heights.filter((height: number) => Math.min(start, end) + 1 < height && height < Math.max(start, end) - 1);
        assert.ok(between.length >= 4, `${chevron} ${label}: the card passes through in-between heights instead of jumping ${JSON.stringify(heights)}`);
        const steps = heights.slice(1).map((height: number, i: number) => Math.sign(height - heights[i]));
        assert.ok(steps.every((step: number) => step === Math.sign(end - start) || step === 0), `${chevron} ${label}: the card moves one way only ${JSON.stringify(heights)}`);
        assert.ok(result.sizes.every((size: any) => Math.abs(size.gap - result.sizes[0].gap) < 1), `${chevron} ${label}: the Runtime card follows the card's edge on every frame ${JSON.stringify(result.sizes.map((size: any) => size.gap))}`);
        assert.ok(result.sizes.some((size: any) => size.transition === transition), `${chevron} ${label}: the same duration and easing as a tab switch, ${transition}`);
        assert.ok(Math.abs(result.height - end) < 1, `${chevron} ${label}: it ends at its own ${to} height ${end}, not ${result.height}`);
        assert.deepEqual([result.inlineHeight, result.overflow], ['', ''], `${chevron} ${label}: nothing is left clipping the card once it lands`);
      }

      // Reduced motion lands at once, as the tab switches do.
      await motion('reduce');
      await evaluate(record);
      await press(chevron);
      const reduced = await evaluate(settled(list));
      assert.deepEqual(reduced.sizes.map((size: any) => Math.round(size.height)), [Math.round(resting.open), Math.round(resting.folded)], `${chevron}: reduced motion goes from the open height straight to the folded one`);
      await press(chevron);
      await until(`!document.querySelector('${list}').hidden`);
      await motion('no-preference');
    }
  });
});
