// The owner asked that switching Run, Build and Publish grows or shrinks the app's workflow card with the same animation
// the Runtime card below it has when its tabs switch, so every tabbed card on Apps behaves the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packager } from '@xr-build/desktop-package/testing';
import { REPO } from '../src/env.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

const CARD = '.project-hero';
const RUNTIME = '.component-settings-card';

// Every size the card is laid out at before a paint, read where the browser reports it: a ResizeObserver runs after the
// tabs' frame callbacks and before the paint, so a size shown for even one frame is in the list. The Runtime card is
// looked up each time because a switch draws it again.
const RECORD = `(() => {
  const card = document.querySelector('${CARD}');
  window.cardSizes = [];
  window.cardSizeObserver?.disconnect();
  window.cardSizeObserver = new ResizeObserver(() => {
    const box = card.getBoundingClientRect();
    window.cardSizes.push({ height: box.height, gap: document.querySelector('${RUNTIME}').getBoundingClientRect().top - box.bottom, transition: card.style.transition });
  });
  window.cardSizeObserver.observe(card);
  return card.getBoundingClientRect().height;
})()`;
const SETTLED = `new Promise(resolve => { const card = document.querySelector('${CARD}'); const wait = () => card.hasAttribute('data-ds-height-animating') ? requestAnimationFrame(wait) : resolve({ height: card.getBoundingClientRect().height, inlineHeight: card.style.height, overflow: card.style.overflow, sizes: window.cardSizes }); requestAnimationFrame(() => requestAnimationFrame(wait)); })`;

test('switching Run, Build and Publish eases the workflow card like the Runtime card\'s tabs', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90_000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { name: 'Gallery viewer', plugins: { 'desktop-package': { title: 'Gallery viewer', id: 'GalleryViewer' } } } });
  const panel = f.server.panel as any;
  panel.packagers = { found: [{ dir: REPO, packager }], problems: [] };
  panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '' }), publish: async () => ({}) } }], problems: [] };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    const motion = (value: string) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await motion('no-preference');
    const app = `document.querySelector('button.proj[data-id="launcher"]')`;
    await navigate(f.server.url, `!!${app}`);
    await evaluate(`${app}.click()`);
    const until = async (expression: string) => {
      for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${await evaluate(`document.querySelector('#detail')?.innerText.slice(0, 400)`)}`);
    };
    await until(`!!document.querySelector('${CARD} [data-surface="build"]:enabled') && !!document.querySelector('${CARD} [data-surface="publish"]') && !!document.querySelector('${RUNTIME}')`);
    const press = async (surface: string) => {
      const { x, y } = await evaluate(`(() => { const box = document.querySelector('${CARD} [role="tab"][data-surface="${surface}"]').getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    const selected = () => evaluate(`document.querySelector('${CARD} [role="tab"][aria-selected="true"]').dataset.surface`);
    // The card's resting height on each surface, with no motion, so each eased switch has a known end.
    await motion('reduce');
    const resting: Record<string, number> = {};
    for (const surface of ['build', 'publish', 'display']) {
      await press(surface);
      await until(`document.querySelector('${CARD} [data-surface="${surface}"]').getAttribute('aria-selected') === 'true'`);
      await sleep(500);
      resting[surface] = (await evaluate(SETTLED)).height;
    }
    assert.ok(resting.build - resting.display > 40, `Build is taller than Run, so the switch has a height to ease: ${JSON.stringify(resting)}`);
    await motion('no-preference');

    // The Runtime card's own tab switch: the animation every tabbed card shares.
    const runtimeTransition = await evaluate(`new Promise(resolve => {
      const card = document.querySelector('${RUNTIME}'), fold = card.querySelector('button[aria-label="Collapse runtime"]');
      fold?.click();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const tabs = [...card.querySelectorAll('[role="tablist"] [role="tab"]')], next = tabs.find(tab => tab.getAttribute('aria-selected') !== 'true' && !tab.disabled);
        const before = card.getBoundingClientRect().height;
        next.click();
        const read = (frames) => card.hasAttribute('data-ds-height-animating') && card.style.transition.startsWith('height') ? resolve({ transition: card.style.transition, before })
          : frames ? requestAnimationFrame(() => read(frames - 1)) : resolve({ transition: null, before });
        requestAnimationFrame(() => read(10));
      }));
    })`);
    assert.match(String(runtimeTransition.transition), /^height \d+ms /, 'the Runtime card\'s tab switch eases its height');
    await evaluate(SETTLED);

    const eased = (from: number, to: number, settled: any, label: string) => {
      const heights = settled.sizes.map((size: any) => size.height);
      const between = heights.filter((height: number) => Math.min(from, to) + 1 < height && height < Math.max(from, to) - 1);
      assert.ok(between.length >= 4, `${label}: the card passes through in-between heights instead of jumping ${JSON.stringify(heights)}`);
      const steps = heights.slice(1).map((height: number, i: number) => Math.sign(height - heights[i]));
      assert.ok(steps.every((step: number) => step === Math.sign(to - from) || step === 0), `${label}: the card moves one way only, with no frame at the end height first ${JSON.stringify(heights)}`);
      assert.ok(settled.sizes.every((size: any) => Math.abs(size.gap - settled.sizes[0].gap) < 1), `${label}: the Runtime card follows the card's edge on every frame ${JSON.stringify(settled.sizes.map((size: any) => size.gap))}`);
      assert.ok(settled.sizes.some((size: any) => size.transition === runtimeTransition.transition), `${label}: the same duration and easing as the Runtime card's tabs, ${runtimeTransition.transition}`);
      assert.ok(Math.abs(settled.height - to) < 1, `${label}: it ends at the surface's own height ${to}, not ${settled.height}`);
      assert.deepEqual([settled.inlineHeight, settled.overflow], ['', ''], `${label}: nothing is left clipping the card once it lands`);
    };

    // A pointer press on each tab, growing and shrinking.
    for (const [from, to] of [['display', 'build'], ['build', 'publish'], ['publish', 'display']]) {
      assert.equal(await selected(), from);
      await evaluate(RECORD);
      await press(to);
      eased(resting[from], resting[to], await evaluate(SETTLED), `${from} to ${to}`);
    }

    // The keyboard moves the selection with the arrow keys, through the same motion.
    await evaluate(`document.querySelector('${CARD} [role="tab"][data-surface="display"]').focus()`);
    const order = await evaluate(`[...document.querySelectorAll('${CARD} [role="tab"]')].map(tab => tab.dataset.surface)`);
    const next = order[order.indexOf('display') + 1];
    await evaluate(RECORD);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    assert.equal(await selected(), next);
    eased(resting.display, resting[next], await evaluate(SETTLED), `arrow key to ${next}`);

    // Quick presses back and forth: each one retargets from where the card is, and the last surface's height is where it ends.
    await press('display'); await evaluate(SETTLED);
    await evaluate(RECORD);
    for (const surface of ['build', 'display', 'build', 'publish']) { await press(surface); await evaluate('new Promise(requestAnimationFrame)'); }
    const quick = await evaluate(SETTLED);
    assert.equal(await selected(), 'publish');
    assert.ok(Math.abs(quick.height - resting.publish) < 1, `quick presses end at Publish's height ${resting.publish}, not ${quick.height}`);
    assert.deepEqual([quick.inlineHeight, quick.overflow], ['', '']);
    const span = [Math.min(...Object.values(resting)) - 1, Math.max(...Object.values(resting)) + 1];
    assert.ok(quick.sizes.every((size: any) => size.height >= span[0] && size.height <= span[1]), `no frame overshoots the surfaces' heights ${JSON.stringify(quick.sizes.map((size: any) => size.height))}`);

    // Reduced motion lands at once, as the Runtime card's tabs do.
    await motion('reduce');
    await evaluate(RECORD);
    await press('build');
    const reduced = await evaluate(SETTLED);
    assert.deepEqual(reduced.sizes.map((size: any) => Math.round(size.height)), [Math.round(resting.publish), Math.round(resting.build)], 'reduced motion goes from the old height straight to the new one');
  });
});
