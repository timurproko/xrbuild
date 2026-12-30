// The owner asked that every card on Apps grows and shrinks with the same animation, so folding or unfolding the Runtime
// or App card with its chevron eases that card's height the way its tab switches do, instead of the card jumping.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

const RUNTIME = '.component-settings-card', APP = '.app-settings-card';
// What sits right under each card: a card that eases moves it on every frame by exactly its own change.
const BELOW = { [RUNTIME]: `document.querySelector('${APP}').getBoundingClientRect().top`, [APP]: `document.querySelector('#project-content').getBoundingClientRect().bottom` };

const appSettings = [
  { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'left' },
  { id: 'masterVolume', label: 'Master volume', type: 'number', min: 0, max: 100, step: 1, control: 'slider', unit: '%', default: 60 },
  { id: 'soundEffects', label: 'Sound effects', type: 'toggle', default: true },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
];

// Every size the card is laid out at before a paint: a ResizeObserver runs after frame callbacks and before the paint, so a
// size shown for even one frame is in the list.
const record = (card: string) => `(() => {
  const card = document.querySelector('${card}');
  window.cardSizes = [];
  window.cardSizeObserver?.disconnect();
  window.cardSizeObserver = new ResizeObserver(() => {
    const box = card.getBoundingClientRect();
    window.cardSizes.push({ height: box.height, gap: ${BELOW[card as keyof typeof BELOW]} - box.bottom, transition: card.style.transition });
  });
  window.cardSizeObserver.observe(card);
})()`;
const settled = (card: string) => `new Promise(resolve => { const card = document.querySelector('${card}'); const wait = () => card.hasAttribute('data-ds-height-animating') ? requestAnimationFrame(wait) : resolve({ height: card.getBoundingClientRect().height, folded: card.hasAttribute('data-collapsed'), inlineHeight: card.style.height, overflow: card.style.overflow, sizes: window.cardSizes }); requestAnimationFrame(() => requestAnimationFrame(wait)); })`;

test('folding and unfolding the Runtime and App cards eases each card like its tab switches', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90_000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { name: 'Sample', appSettings, appSettingSections: [{ label: 'Sound', settings: ['masterVolume', 'soundEffects', 'music'] }] } });
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Tall enough that both cards, expanded, stay in view, so the page never scrolls under the pointer.
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false });
    const motion = (value: string) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    const app = `document.querySelector('button.proj[data-id="launcher"]')`;
    await navigate(f.server.url, `!!${app}`);
    await evaluate(`${app}.click()`);
    const until = async (expression: string) => {
      for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${await evaluate(`document.querySelector('#detail')?.innerText.slice(0, 400)`)}`);
    };
    await until(`!!document.querySelector('${RUNTIME} [data-collapse="settings"]') && [...document.querySelectorAll('${APP} [role="tab"]')].some(tab => tab.textContent === 'Sound') && !document.querySelector('${RUNTIME}').hasAttribute('data-collapsed') && !document.querySelector('${APP}').hasAttribute('data-collapsed')`);
    await sleep(500);
    const chevron = (card: string) => `${card} [data-collapse="${card === RUNTIME ? 'settings' : 'app'}"]`;
    const press = async (card: string) => {
      const { x, y } = await evaluate(`(() => { const box = document.querySelector('${chevron(card)}').getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };

    // Each card's resting height expanded and folded, with no motion, so each eased fold has a known end.
    await motion('reduce');
    const resting: Record<string, { open: number; folded: number }> = {};
    for (const card of [RUNTIME, APP]) {
      const open = (await evaluate(settled(card))).height;
      await press(card);
      await until(`document.querySelector('${card}').hasAttribute('data-collapsed')`);
      await sleep(300);
      const folded = (await evaluate(settled(card))).height;
      await press(card);
      await until(`!document.querySelector('${card}').hasAttribute('data-collapsed')`);
      await sleep(300);
      resting[card] = { open, folded };
      assert.ok(open - folded > 40, `${card} is shorter folded, so its fold has a height to ease: ${JSON.stringify(resting[card])}`);
    }
    await motion('no-preference');

    // Runtime's own tab switch: the animation every tabbed card shares, and the one a fold must use.
    await press(RUNTIME);
    await until(`document.querySelector('${RUNTIME}').hasAttribute('data-collapsed')`);
    await evaluate(settled(RUNTIME));
    const tab = (selected: boolean) => `[...document.querySelectorAll('${RUNTIME} .settings-section-tabs [role="tab"]')].find(tab => (tab.getAttribute('aria-selected') === 'true') === ${selected} && !tab.disabled)`;
    const first = await evaluate(`${tab(true)}.dataset.tab`);
    const transition = await evaluate(`new Promise(resolve => {
      const card = document.querySelector('${RUNTIME}');
      ${tab(false)}.click();
      const read = frames => card.hasAttribute('data-ds-height-animating') && card.style.transition.startsWith('height') ? resolve(card.style.transition)
        : frames ? requestAnimationFrame(() => read(frames - 1)) : resolve(null);
      requestAnimationFrame(() => read(10));
    })`);
    assert.match(String(transition), /^height \d+ms /, 'the Runtime card\'s tab switch eases its height');
    await evaluate(settled(RUNTIME));
    // The folded height is the selected section's: back to the one it was measured with, then open again.
    await motion('reduce');
    await evaluate(`document.querySelector('${RUNTIME} .settings-section-tabs [data-tab="${first}"]').click()`);
    await until(`${tab(true)}.dataset.tab === '${first}'`);
    await press(RUNTIME);
    await until(`!document.querySelector('${RUNTIME}').hasAttribute('data-collapsed')`);
    await sleep(300);
    await motion('no-preference');

    for (const card of [RUNTIME, APP]) {
      for (const [from, to, label] of [['open', 'folded', 'fold'], ['folded', 'open', 'unfold']] as const) {
        await evaluate(record(card));
        await press(card);
        const result = await evaluate(settled(card));
        const heights = result.sizes.map((size: any) => size.height), start = resting[card][from], end = resting[card][to];
        assert.equal(result.folded, to === 'folded');
        const between = heights.filter((height: number) => Math.min(start, end) + 1 < height && height < Math.max(start, end) - 1);
        assert.ok(between.length >= 4, `${card} ${label}: the card passes through in-between heights instead of jumping ${JSON.stringify(heights)}`);
        const steps = heights.slice(1).map((height: number, i: number) => Math.sign(height - heights[i]));
        assert.ok(steps.every((step: number) => step === Math.sign(end - start) || step === 0), `${card} ${label}: the card moves one way only, with no frame at the end height first ${JSON.stringify(heights)}`);
        assert.ok(result.sizes.every((size: any) => Math.abs(size.gap - result.sizes[0].gap) < 1), `${card} ${label}: what is below follows the card's edge on every frame ${JSON.stringify(result.sizes.map((size: any) => size.gap))}`);
        assert.ok(result.sizes.some((size: any) => size.transition === transition), `${card} ${label}: the same duration and easing as a tab switch, ${transition}`);
        assert.ok(Math.abs(result.height - end) < 1, `${card} ${label}: it ends at its own ${to} height ${end}, not ${result.height}`);
        assert.deepEqual([result.inlineHeight, result.overflow], ['', ''], `${card} ${label}: nothing is left clipping the card once it lands`);
      }
    }

    // A second press mid-fold turns back from where the card is and lands at the open height, never past either end.
    await evaluate(record(RUNTIME));
    await press(RUNTIME);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await press(RUNTIME);
    const back = await evaluate(settled(RUNTIME));
    assert.equal(back.folded, false);
    assert.ok(Math.abs(back.height - resting[RUNTIME].open) < 1, `a quick second press ends at the open height ${resting[RUNTIME].open}, not ${back.height}`);
    assert.ok(back.sizes.every((size: any) => size.height >= resting[RUNTIME].folded - 1 && size.height <= resting[RUNTIME].open + 1), `no frame overshoots ${JSON.stringify(back.sizes.map((size: any) => size.height))}`);

    // Reduced motion lands at once, as the tab switches do.
    await motion('reduce');
    for (const card of [RUNTIME, APP]) {
      await evaluate(record(card));
      await press(card);
      const reduced = await evaluate(settled(card));
      assert.deepEqual(reduced.sizes.map((size: any) => Math.round(size.height)), [Math.round(resting[card].open), Math.round(resting[card].folded)], `${card}: reduced motion goes from the open height straight to the folded one`);
    }
  });
});
