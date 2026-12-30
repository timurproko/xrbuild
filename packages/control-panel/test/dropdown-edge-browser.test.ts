// The owner asked that an open dropdown list line up with its trigger's left edge, or with its right edge when the left
// would run past the card around it or the window, and never sit at an offset in between while either edge fits.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

/** The Design page's Pill sample, with room to its right inside its card. */
const PILL_WITH_ROOM = `document.querySelector('[name="sample-pill"]').closest('.dropdown').querySelector('.dropdown-btn')`;
/** Build's package mode pill, at the right edge of the Build card. */
const BUILD_PILL = `document.querySelector('button#act-embed')`;
const OPEN_LIST = `[...document.querySelectorAll('.dropdown-list')].find(list => list.getClientRects().length && list.querySelector('[role="option"]'))`;

type Edges = { start: boolean; end: boolean; inCard: boolean; inWindow: boolean; read: string };

test('an open dropdown lines up with its pill\'s left edge, or its right edge where the left would leave the card', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const size = (width: number) => send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(20); } assert.fail(expression); };
    // A scroll or resize closes an open dropdown, and the browser reports either a frame after it happens: the Design
    // sidebar nudges its list as the page shows, and a new width resizes the window.
    const settled = () => evaluate(`document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))`);
    // Opens the dropdown as a press does, reads the list's edges against its trigger, its card and the window, and closes it.
    const edges = async (trigger: string): Promise<Edges> => {
      const read = await evaluate(`(async () => {
        ${trigger}.click();
        for (let i = 0; i < 100 && !${OPEN_LIST}; i++) await new Promise(resolve => setTimeout(resolve, 20));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const open = ${OPEN_LIST};
        if (!open) throw new Error('the dropdown list did not open or closed again');
        const button = ${trigger}.getBoundingClientRect(), list = open.getBoundingClientRect(), card = ${trigger}.closest('.ds-card,.card').getBoundingClientRect();
        return { start: Math.abs(list.left - button.left) < 0.5, end: Math.abs(list.right - button.right) < 0.5,
          inCard: list.left >= card.left - 0.5 && list.right <= card.right + 0.5, inWindow: list.left >= 7.5 && list.right <= innerWidth - 7.5,
          read: 'list ' + list.left + '..' + list.right + ', pill ' + button.left + '..' + button.right + ', card ' + card.left + '..' + card.right + ', window ' + innerWidth };
      })()`) as Edges;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await until(`!${OPEN_LIST}`);
      return read;
    };
    await size(1440);
    await navigate(`${server.url}design?page=select`, `!document.querySelector('[data-page-pending]') && !!${PILL_WITH_ROOM}?.getClientRects().length`);
    await settled();
    const room = await edges(PILL_WITH_ROOM);
    assert.deepEqual([room.start, room.end, room.inCard, room.inWindow], [true, false, true, true], `a pill with room opens its list from its left edge: ${room.read}`);

    await navigate(`${server.url}gallery/fixtures/workflow-card.html?state=build`, `document.documentElement.dataset.fixtureReady === 'true' && !!${BUILD_PILL}`);
    await settled();
    const { read: nearRead, ...near } = await edges(BUILD_PILL);
    assert.deepEqual(near, { start: false, end: true, inCard: true, inWindow: true }, `a pill at the card's right edge opens its list from its right edge: ${nearRead}`);

    // A narrow window: the Build pill's list still keeps to its right edge inside the card and the window.
    await size(420);
    await until(`innerWidth === 420`);
    await settled();
    const { read: narrowRead, ...narrow } = await edges(BUILD_PILL);
    assert.deepEqual(narrow, { start: false, end: true, inCard: true, inWindow: true }, `in a narrow window the Build pill's list keeps to its right edge: ${narrowRead}`);
  });
});
