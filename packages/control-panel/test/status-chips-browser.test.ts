import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// The summary chips beside a dropdown (RUN's values; the Hands readiness uses the same line) stay on one line: as many as
// fit, whole, then a '…' chip whose tooltip lists every label, one per line; only '…' when not even one fits; all chips
// and no '…' when they fit. The person's 125% zoom.
test('summary chips stay on one line: the chips that fit, then …, which lists them all', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`localStorage.setItem('panel.selected', 'launcher'); document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('[data-settings-section="run"] .status-chips .state')`);
    const line = `document.querySelector('[data-settings-section="run"] .status-chips')`;
    // Narrows (or widens) the RUN section; the chips refit through their ResizeObserver.
    const width = async (px: number | null) => { await evaluate(`document.querySelector('[data-settings-section="run"]').style.width = ${px === null ? "''" : `'${px}px'`}`); await sleep(250); };
    const measure = () => evaluate(`(() => { const l = ${line}, lr = l.getBoundingClientRect(), box = l.closest('.field-with-status').querySelector('.dropdown-btn').getBoundingClientRect();
      const shown = [...l.querySelectorAll(':scope > .state')].filter(c => c.getClientRects().length), more = l.querySelector('.status-chips-more');
      return { labels: [...l.querySelectorAll(':scope > .state:not(.status-chips-more)')].map(c => c.textContent.trim()), shown: shown.map(c => c.textContent.trim()),
        tops: [...new Set(shown.map(c => Math.round(c.getBoundingClientRect().top)))], whole: shown.every(c => { const r = c.getBoundingClientRect(); return r.left >= lr.left - 0.5 && r.right <= lr.right + 0.5; }),
        centred: shown.every(c => { const r = c.getBoundingClientRect(); return Math.abs((r.top + r.height / 2) - (box.top + box.height / 2)) <= 0.5; }),
        more: more && !more.hidden ? more.dataset.tooltip : null, rowHeight: l.closest('.field-with-status').getBoundingClientRect().height, boxHeight: box.height }; })()`) as Promise<any>;

    // Wide: every chip, no '…', one line centred on the dropdown; the row is the dropdown's height.
    await width(null);
    const wide = await measure();
    assert.ok(wide.labels.length >= 3, `RUN shows its values (${wide.labels})`);
    assert.deepEqual(wide.shown, wide.labels, 'wide: every chip shows');
    assert.equal(wide.more, null, 'wide: no …');
    assert.equal(wide.tops.length, 1, 'one line');
    assert.ok(wide.centred, 'centred on the dropdown');
    assert.ok(Math.abs(wide.rowHeight - wide.boxHeight) <= 1, `the row is the dropdown's height (${wide.rowHeight} vs ${wide.boxHeight})`);

    // Narrow: some chips, then '…'; no second line; no chip cut.
    let narrow: any = null;
    for (const px of [760, 720, 680, 640, 600, 560]) {
      await width(px);
      const m = await measure();
      if (m.more !== null && m.shown.length >= 2) { narrow = m; break; }
    }
    assert.ok(narrow, 'a narrow section shows some chips and …');
    assert.equal(narrow.shown.at(-1), '…', 'the … chip ends the line');
    assert.deepEqual(narrow.shown.slice(0, -1), narrow.labels.slice(0, narrow.shown.length - 1), 'the first chips, in order');
    assert.ok(narrow.shown.length - 1 < narrow.labels.length, 'not every chip fits');
    assert.equal(narrow.tops.length, 1, 'no second line');
    assert.ok(narrow.whole, 'no chip is cut');
    assert.ok(narrow.centred, 'still centred on the dropdown');
    assert.equal(narrow.more, narrow.labels.join('\n'), '… lists every label, one per line');

    // Hovering '…' shows them in the panel's tooltip; so does keyboard focus.
    const more = `${line}.querySelector('.status-chips-more')`;
    const at = await evaluate(`(() => { const r = ${more}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as any;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await until(`[...document.querySelectorAll('.xrb-tooltip')].some(t => t.matches(':popover-open') && t.textContent === ${more}.dataset.tooltip)`, 'hover shows every label');
    assert.equal(await evaluate(`getComputedStyle([...document.querySelectorAll('.xrb-tooltip')].find(t => t.matches(':popover-open'))).whiteSpace`), 'pre-line', 'one label per line');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await until(`![...document.querySelectorAll('.xrb-tooltip')].some(t => t.matches(':popover-open'))`, 'the tooltip leaves with the pointer');
    // Keyboard: Tab from the Preset dropdown reaches '…'.
    await evaluate(`${line}.closest('.field-with-status').querySelector('.dropdown-btn').focus()`);
    for (let i = 0; i < 4 && !await evaluate(`document.activeElement === ${more}`); i++)
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.equal(await evaluate(`document.activeElement === ${more}`), true, '… takes keyboard focus');
    await until(`[...document.querySelectorAll('.xrb-tooltip')].some(t => t.matches(':popover-open') && t.textContent === ${more}.dataset.tooltip)`, 'focus shows every label');
    await evaluate(`${more}.blur()`);

    // Not even one chip fits: only '…'.
    await evaluate(`${line}.style.width = '40px'`); await sleep(250);
    const tiny = await measure();
    assert.deepEqual(tiny.shown, ['…'], `only … (${JSON.stringify(tiny)})`);
    assert.equal(tiny.more, tiny.labels.join('\n'));

    // Wide again: all chips back, no '…'.
    await evaluate(`${line}.style.width = ''`); await width(null);
    const back = await measure();
    assert.deepEqual(back.shown, back.labels);
    assert.equal(back.more, null);
  });
});
