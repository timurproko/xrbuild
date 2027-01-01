import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';

// Ring and Ring with dot use one Cursor option but distinct saved cursor values; returning to Ring restores the choice.
// Intent (captain): Ring's preview is the button of its style menu, Ring or Ring with dot, as the Pointer tab's dot style
// item is, in place of a separate Dot switch.
test("Settings' MOUSE section: per app, only with Mouse; Cursor and its preview, which chooses Ring or Ring with dot", { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // The person's 125% zoom on a 1920 x 1080 screen.
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async (id: string) => {
      await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('#component-settings')`);
      await evaluate(`localStorage.setItem('panel.selected', ${JSON.stringify(id)}); document.querySelector('[data-id="${id}"]')?.click()`);
      const settings = `#component-settings[data-dropdown-scope^="${id}:"]`;
      // Projection unlocks when saved Run settings are applied; Display can still be refreshing the screen inventory.
      await until(`${runSettingsRead(id)} && !!document.querySelector('${settings} #act-flat:enabled') && !document.querySelector('${settings} .cursor-settings-group [aria-busy="true"]')`, `${id}: saved Run settings and any Mouse controls are ready`);
    };
    const choose = async (value: string) => {
      await evaluate(`(() => { const input = document.querySelector('#component-settings [name="cursor"]'); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    };
    const client = runSettingsClient(f.server.url);
    const stored = async (id: string) => (await client.view(id)).values.mouse?.cursor;
    const savedAs = async (id: string, value: string | undefined) => { for (let i = 0; i < 100 && await stored(id) !== value; i++) await sleep(50); assert.equal(await stored(id), value, `${id} stores ${value}`); };
    const dot = `document.querySelector('#component-settings [name="cursorDot"]')`, ringButton = `document.querySelector('#component-settings .cursor-preview .dropdown-btn')`;
    const key = async (name: string, code: number, text?: string) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
    };
    // The preview: which cursor it draws, whether the drawing is whole (no opaque pixel on the image's edge), and where it
    // sits against the dropdown box (its centre on the box's centre).
    // Every panel redraw makes the Settings controls again, and one can land while the drawing decodes. An element it
    // detached has no computed style (its background reads '', a tile) and no box, so the drawing decodes from its own
    // copy of the image and the page is read only after that await, in one synchronous step.
    const preview = async () => await evaluate(`(async () => {
      const src = document.querySelector('#component-settings .cursor-preview img')?.getAttribute('src');
      if (!src) return null;
      const drawing = new Image(); drawing.src = src; await drawing.decode();
      const shown = document.querySelector('#component-settings .cursor-preview'), img = shown?.querySelector('img'), box = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown').querySelector('.dropdown-btn').getBoundingClientRect();
      if (img?.getAttribute('src') !== src) throw new Error('the preview changed its drawing while it decoded');
      const c = document.createElement('canvas'); c.width = drawing.naturalWidth; c.height = drawing.naturalHeight; const x = c.getContext('2d'); x.drawImage(drawing, 0, 0);
      const data = x.getImageData(0, 0, c.width, c.height).data, alpha = (px, py) => data[(py * c.width + px) * 4 + 3];
      let edge = 0, ink = 0; for (let py = 0; py < c.height; py++) for (let px = 0; px < c.width; px++) { const a = alpha(px, py); if (a > 8) { ink++; if (px === 0 || py === 0 || px === c.width - 1 || py === c.height - 1) edge++; } }
      const r = img.getBoundingClientRect(), s = getComputedStyle(shown), tile = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0;
      return { style: shown.dataset.cursorPreview, image: img.getAttribute('src'), ink, edge, tile, centre: (r.top + r.height / 2) - (box.top + box.height / 2), dropWidth: box.width, slot: shown.querySelector('.cursor-preview-mark').getBoundingClientRect().left, previewRight: r.right, fieldRight: shown.closest('.cursor-preview-field').getBoundingClientRect().right,
        caption: (c => { c.querySelector('.dropdown')?.remove(); return c.textContent.trim(); })(shown.closest('.cursor-preview-field').cloneNode(true)) + (shown.closest('.cursor-preview-field').querySelector('[class*="badge"], [class*="caption"]') ? 'badge' : ''), help: !!document.querySelector('#component-settings .cursor-settings-group .ds-help') }; })()`) as any;
    let layout: any;
    const previewIs = async (style: string) => {
      await until(`document.querySelector('#component-settings .cursor-preview')?.dataset.cursorPreview === '${style}' && !!document.querySelector('#component-settings .cursor-preview img')`, `the preview shows ${style}`);
      const shown = await preview();
      assert.equal(shown.caption, '', `${style}: the cursor alone, no caption or badge (Auto too)`);
      assert.equal(shown.help, false, `${style}: no description text`);
      assert.equal(shown.tile, false, `${style}: no tile behind the cursor`);
      assert.ok(shown.ink > 30 && shown.edge === 0, `${style}: the cursor is drawn whole (${shown.ink} drawn pixels, ${shown.edge} on the edge)`);
      assert.ok(Math.abs(shown.centre) <= 0.5, `${style}: centred on the dropdown's row (${shown.centre})`);
      // The row never moves: one dropdown width and one preview place for every option, a style button or not.
      layout ??= shown;
      for (const key of ['dropWidth', 'slot', 'fieldRight']) assert.ok(Math.abs(shown[key] - layout[key]) <= 0.5, `${style}: ${key} stays (${shown[key]} vs ${layout[key]})`);
      return shown;
    };

    await open('launcher');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#settings-sections > .component-settings-group')].map(g => g.querySelector('h2')?.textContent ?? null)`), [null, 'Display', 'Mouse', 'Hands', 'Render'], 'Display and Mouse follow the unheaded first (Other) Runtime section');
    const choices = await evaluate(`(() => { const d = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown'); return { options: d.dataset.options.split('|'), disabled: d.dataset.disabled ?? '', labels: JSON.parse(d.dataset.labels) }; })()`) as any;
    assert.deepEqual(choices.options, ['auto', 'system', 'ring', 'arrow'], 'Auto, System, one Ring entry and Arrow; no Ring with dot');
    assert.equal(choices.disabled, '', 'no option is disabled');
    assert.deepEqual(choices.labels, { auto: 'Auto', system: 'System', ring: 'Ring', arrow: 'Arrow' });
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'auto', 'unset shows the runtime default, Auto');
    assert.equal(await evaluate(`!!${dot}`), false, 'no Ring style for Auto');
    // Auto on a desktop display shows the cursor it resolves to, the system pointer, with no caption.
    await previewIs('system');

    // Ring: the dropdown and the preview fill the first column, and the preview is the round button of Ring's style menu,
    // named for screen readers: no Dot switch and no second row. Stored as ring.
    await choose('ring'); await savedAs('launcher', 'ring');
    await until(`!!${dot}`, 'Ring offers its style');
    const ring = await previewIs('ring');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').closest('.ds-field-label').firstChild.textContent.trim()`), 'Cursor');
    assert.deepEqual(await evaluate(`(() => { const b = ${ringButton}, d = b.closest('.dropdown'); return { value: ${dot}.value, name: b.getAttribute('aria-label'), popup: b.getAttribute('aria-haspopup'),
      swatch: d.matches('.ds-select-swatch') && d.parentElement.classList.contains('cursor-preview'), options: d.dataset.options, labels: JSON.parse(d.dataset.labels), hidden: !!b.closest('[aria-hidden="true"]'),
      switches: document.querySelectorAll('#component-settings .cursor-settings-group [role="switch"]').length }; })()`),
      { value: 'off', name: 'Ring style, Ring', popup: 'listbox', swatch: true, options: 'off|on', labels: { off: 'Ring', on: 'Ring with dot' }, hidden: false, switches: 0 });
    await evaluate(`(() => { const t = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]'); if (t.value !== 'accent') { t.value = 'accent'; t.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    await until(`!!document.querySelector('[name="componentSettings.bundled:ui-kit.accentColor"]')`, 'Color shows for the accent theme');
    const cell = (selector: string) => `(() => { let c = document.querySelector('${selector}'); while (c.parentElement && !c.parentElement.classList.contains('settings-grid')) c = c.parentElement; return c.getBoundingClientRect(); })()`;
    const row = await evaluate(`(() => { const p = document.querySelector('#component-settings .cursor-preview-mark').getBoundingClientRect(), b = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown').querySelector('.dropdown-btn').getBoundingClientRect(), tb = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]').closest('.dropdown').querySelector('.dropdown-btn').getBoundingClientRect(), tg = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]').closest('.settings-grid'), c = ${cell('#component-settings [name="cursor"]')}, t = ${cell('[name="componentSettings.bundled:ui-kit.theme"]')}, k = t.right + parseFloat(getComputedStyle(tg).columnGap), r = ${ringButton}.getBoundingClientRect();
      return { previewRight: p.right, columnRight: t.right, themeRight: t.right, gap: p.left - b.right, dropLeft: b.left, themeLeft: tb.left, cursorLeft: c.left, columnLeft: t.left, secondColumnLeft: k,
        scaleLeft: ${cell('#settings-cursor-scale')}.left, scaleTop: ${cell('#settings-cursor-scale')}.top, cursorTop: c.top, slot: [p.left, p.top, p.right, p.bottom], button: [r.left, r.top, r.right, r.bottom],
        rows: [...document.querySelectorAll('#component-settings .cursor-settings-group .settings-grid > *')].map(e => Math.round(e.getBoundingClientRect().top)) }; })()`) as any;
    // The preview's slot ends exactly where the App card's first column (Theme's) ends; the Cursor dropdown starts with Theme's and stops the regular
    // 12px gap before the slot.
    assert.ok(Math.abs(row.previewRight - row.themeRight) <= 0.5 && Math.abs(row.themeRight - row.columnRight) <= 0.5, `the preview's slot ends on the other dropdowns' right edge (${JSON.stringify(row)})`);
    assert.ok(Math.abs(row.dropLeft - row.themeLeft) <= 0.5 && Math.abs(row.cursorLeft - row.columnLeft) <= 0.5 && Math.abs(row.gap - 12) <= 0.5, `the Cursor dropdown fills the column up to a normal gap (${JSON.stringify(row)})`);
    // One row holds Cursor and Scale (Scale where the second column starts); the style button covers the preview's slot.
    assert.ok(Math.abs(row.scaleLeft - row.secondColumnLeft) <= 0.5 && Math.abs(row.scaleTop - row.cursorTop) <= 0.5, `Scale is on the Cursor row where the second column starts (${JSON.stringify(row)})`);
    assert.equal(new Set(row.rows).size, 1, `one row with Ring (${JSON.stringify(row)})`);
    assert.ok(row.button.every((edge: number, i: number) => Math.abs(edge - row.slot[i]) <= 0.5), `the style button covers the preview's slot (${JSON.stringify(row)})`);

    // By keyboard, as the Pointer tab's item: Enter opens Ring and Ring with dot, each with its picture and Ring checked;
    // Down and Enter choose Ring with dot: ring-dot, and the preview shows the dot. Ring -> System -> Arrow -> Ring keeps it.
    await evaluate(`${ringButton}.focus()`); await key('Enter', 13, '\r');
    await until(`!!document.querySelector('.dropdown-list:not([hidden]) [role="option"]')`, 'Enter opens the style menu');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list:not([hidden]) [role="option"]')].map(o => [o.textContent.trim(), o.getAttribute('aria-selected'), !!o.querySelector('img.ds-option-icon')])`),
      [['Ring', 'true', true], ['Ring with dot', 'false', true]]);
    await key('ArrowDown', 40); await key('Enter', 13, '\r'); await savedAs('launcher', 'ring-dot');
    const ringDot = await previewIs('ring-dot');
    assert.notEqual(ringDot.image, ring.image, 'the dot shows in the preview');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'ring', 'ring-dot shows as Ring');
    await choose('system'); await savedAs('launcher', 'system');
    await until(`!${dot}`, 'no Ring style for System');
    const system = await previewIs('system');
    await choose('arrow'); await savedAs('launcher', 'arrow');
    await until(`!${dot}`, 'no Ring style for Arrow');
    const arrow = await previewIs('arrow');
    assert.notEqual(arrow.image, system.image, 'Arrow and System look different');
    await choose('ring'); await savedAs('launcher', 'ring-dot');
    await until(`${dot}?.value === 'on' && ${ringButton}?.getAttribute('aria-label') === 'Ring style, Ring with dot'`, 'Ring with dot is remembered');

    // Per app: another app keeps its own value.
    await open('plain');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'auto');
    await choose('ring'); await savedAs('plain', 'ring');
    assert.equal(await stored('launcher'), 'ring-dot', 'the other app keeps its cursor');
    await open('launcher');
    assert.equal(await evaluate(`${dot}?.value`), 'on');

    // Auto on a 3D panel display resolves to the scene arrow.
    await open('plain');
    await choose('auto'); await savedAs('plain', 'auto');
    await client.choose('plain', { general: { display: 'provider:stereo-panel' }, mouse: { cursor: 'auto' } });
    await open('plain');
    await previewIs('arrow');

    // Without Mouse in the Run inputs there is no MOUSE section.
    await client.choose('plain', { general: { inputs: ['keyboard', 'hand'] } });
    await open('plain');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings .cursor-settings-group')`), false, 'no MOUSE section without Mouse');

    // The global Settings page shows no Cursor. The app opened last keeps its own settings card in the page, hidden, and
    // draws it a moment after Settings does, so only a control the page shows counts.
    await open('launcher');
    await navigate(`${f.server.url}settings/`, `!!document.querySelector('#panel-appearance')`);
    assert.equal(await evaluate(`document.querySelector('#global-settings').getClientRects().length > 0`), true, 'Settings is the page shown');
    assert.equal(await evaluate(`[...document.querySelectorAll('#app-preferences, [name="cursor"]')].filter(e => e.getClientRects().length > 0).length`), 0);
  });
});

// Scale: the panel's number field with a slider, in the second column from its left edge; the preview grows inside its
// slot and nothing moves. Cursor, Ring's style and Scale stay live while the app runs: saved at once
// (the running app reads them from the panel); every other locked field stays locked.
test("Settings' MOUSE Scale: aligned in the second column, the preview follows it, and the Mouse controls stay live during a run", { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async (id: string) => {
      await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('#component-settings')`);
      await evaluate(`localStorage.setItem('panel.selected', ${JSON.stringify(id)}); document.querySelector('[data-id="${id}"]')?.click()`);
      await until(`${runSettingsRead(id)} && !!document.querySelector('#component-settings [data-settings-section="general"]') && !!document.querySelector('#component-settings .cursor-preview img')`);
    };
    const client = runSettingsClient(f.server.url);
    const saved = async (key: 'cursor' | 'cursorScale', value: unknown) => {
      const current = async () => (await client.view('launcher')).values.mouse?.[key];
      for (let i = 0; i < 100 && await current() !== value; i++) await sleep(50);
      assert.equal(await current(), value, `launcher stores ${key} ${value}`);
    };
    const choose = (value: string) => evaluate(`(() => { const input = document.querySelector('#component-settings [name="cursor"]'); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const slide = (value: number) => evaluate(`(() => { const r = document.querySelector('[data-cursor-scale-range]'); r.value = '${value}'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const geometry = () => evaluate(`(() => { const rect = el => el.getBoundingClientRect(), cell = el => { while (el.parentElement && !el.parentElement.classList.contains('settings-grid')) el = el.parentElement; return rect(el); };
      const number = document.querySelector('#settings-cursor-scale'), slider = document.querySelector('[data-cursor-scale-range]'), img = document.querySelector('#component-settings .cursor-preview img'), slot = document.querySelector('#component-settings .cursor-preview-mark');
      const theme = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]'), grid = theme.closest('.settings-grid'), ring = document.querySelector('#component-settings .cursor-preview .dropdown-btn'), box = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown').querySelector('.dropdown-btn');
      const firstCol = cell(document.querySelector('#component-settings [name="cursor"]'));
      return { firstLeft: firstCol.left, firstRight: firstCol.right, firstBottom: firstCol.bottom, rows: [...document.querySelectorAll('#component-settings .cursor-settings-group .settings-grid > *')].map(e => Math.round(rect(e).top)), label: document.querySelector('#settings-cursor-scale-label').textContent, labelLeft: rect(document.querySelector('#settings-cursor-scale-label')).left, numberLeft: rect(number.closest('.ds-number-control') ?? number).left,
        sliderRight: rect(slider).right, secondLeft: cell(number).left, secondRight: cell(number).right, themeLeft: cell(theme).right + parseFloat(getComputedStyle(grid).columnGap), themeRight: rect(grid).right - parseFloat(getComputedStyle(grid).paddingRight),
        numberCentre: rect(number).top + rect(number).height / 2, boxCentre: rect(box).top + rect(box).height / 2, imgHeight: rect(img).height, imgLeft: rect(img).left, boxRight: rect(box).right, imgRight: rect(img).right, slotLeft: rect(slot).left, slotRight: rect(slot).right, slotTop: rect(slot).top, slotBottom: rect(slot).bottom, imgTop: rect(img).top, imgBottom: rect(img).bottom, dropWidth: rect(box).width,
        number: number.value, slider: slider.value, min: number.min, max: number.max, step: number.step, disabled: [number.disabled, slider.disabled, document.querySelector('#component-settings [name="cursor"]').closest('.dropdown').querySelector('.dropdown-btn').disabled, ring?.disabled ?? null] }; })()`) as Promise<any>;

    await open('launcher');
    // The App card's grid, where UI Kit's Theme fills the first column, shows where the second column starts and ends.
    await evaluate(`(() => { const t = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]'); if (t.value !== 'accent') { t.value = 'accent'; t.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    await until(`!!document.querySelector('[name="componentSettings.bundled:ui-kit.accentColor"]')`, 'Color shows for the accent theme');
    const g1 = await geometry();
    assert.equal(g1.label, 'Scale');
    assert.deepEqual([g1.min, g1.max, g1.step, g1.number, g1.slider], ['1', '5', '0.1', '1', '1'], 'range 1 to 5 in steps of 0.1, default 1');
    assert.ok(Math.abs(g1.secondLeft - g1.themeLeft) <= 0.5 && Math.abs(g1.labelLeft - g1.themeLeft) <= 0.5 && Math.abs(g1.numberLeft - g1.themeLeft) <= 0.5, `without Ring, Scale starts the second column (${JSON.stringify(g1)})`);
    assert.ok(Math.abs(g1.sliderRight - g1.themeRight) <= 1, `the slider ends on the column's right edge (${g1.sliderRight} vs ${g1.themeRight})`);
    assert.ok(Math.abs(g1.numberCentre - g1.boxCentre) <= 1, `Scale is on the Cursor row (${g1.numberCentre} vs ${g1.boxCentre})`);

    assert.equal(new Set(g1.rows).size, 1, 'one row without Ring: no empty second row');
    // Ring: its style is chosen from the preview, so the section keeps one row; Scale stays where it was.
    await choose('ring'); await saved('cursor', 'ring');
    await until(`!!document.querySelector('#component-settings .cursor-preview .dropdown-btn')`);
    const g2 = await geometry();
    assert.ok(g2.rows.length === 2 && new Set(g2.rows).size === 1, `one row with Ring too (${JSON.stringify(g2)})`);
    for (const key of ['secondLeft', 'labelLeft', 'sliderRight', 'numberCentre']) assert.ok(Math.abs(g2[key] - g1[key]) <= 0.5, `Scale stays put with Ring (${key})`);
    assert.ok(Math.abs(g2.sliderRight - g2.themeRight) <= 1, 'Scale still ends on the column edge');

    // The slider moves the number and the preview at once, saves on release; the preview stays inside its slot, flush
    // right, and nothing else moves.
    await choose('arrow'); await saved('cursor', 'arrow');
    await until(`document.querySelector('#component-settings .cursor-preview')?.dataset.cursorPreview === 'arrow'`);
    const small = await geometry();
    await slide(5); await saved('cursorScale', 5);
    await until(`document.querySelector('#settings-cursor-scale')?.value === '5'`);
    const large = await geometry();
    await slide(1); await saved('cursorScale', 1);
    await until(`document.querySelector('#settings-cursor-scale')?.value === '1'`);
    const smallest = await geometry();
    // At every scale: the slot keeps its size and place (a regular gap after the dropdown, its right edge on the column's);
    // the cursor is centred in it, grows about that centre and never leaves it; the dropdown keeps its width.
    assert.ok(large.imgHeight > small.imgHeight * 1.4, `the preview grows with the scale (${small.imgHeight} -> ${large.imgHeight})`);
    assert.ok(Math.abs(smallest.imgHeight - small.imgHeight) <= 0.5, 'back at 1, the first size');
    for (const g of [small, large, smallest]) {
      assert.ok(Math.abs(g.slotLeft - g.boxRight - 12) <= 0.5 && Math.abs(g.slotRight - g.firstRight) <= 0.5, `the slot: a regular gap after the dropdown, on the column edge, at scale ${g.number} (${JSON.stringify(g)})`);
      assert.ok(Math.abs((g.imgLeft + g.imgRight) / 2 - (g.slotLeft + g.slotRight) / 2) <= 0.5 && Math.abs((g.imgTop + g.imgBottom) / 2 - (g.slotTop + g.slotBottom) / 2) <= 0.5, `centred in the slot at scale ${g.number}`);
      assert.ok(g.imgTop >= g.slotTop - 0.5 && g.imgBottom <= g.slotBottom + 0.5 && g.imgLeft >= g.slotLeft - 0.5 && g.imgRight <= g.slotRight + 0.5, `inside the slot at scale ${g.number}`);
      for (const key of ['dropWidth', 'slotLeft', 'slotRight', 'slotTop', 'slotBottom', 'secondLeft', 'sliderRight']) assert.ok(Math.abs(g[key] - small[key]) <= 0.5, `${key} stays at scale ${g.number}`);
    }
    // A typed value is clamped and snapped to the range.
    await evaluate(`(() => { const n = document.querySelector('#settings-cursor-scale'); n.value = '7'; n.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await saved('cursorScale', 5);

    // System shows the drawn system pointer.
    await choose('system'); await saved('cursor', 'system');
    await until(`document.querySelector('#component-settings .cursor-preview')?.dataset.cursorPreview === 'system' && !!document.querySelector('#component-settings .cursor-preview img')`);

    // A run: Cursor, Ring's style and Scale stay enabled and save through the live cursor route; General's saved Display stays locked.
    const run = { ...f.server.panel.runner.state(), projectId: 'launcher', phase: 'running', startedMs: Date.now() };
    (f.server.panel.runner as any).s = run; f.server.hub.send('run', run);
    await until(`document.querySelector('#component-settings [name="display"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')?.disabled === true`, 'General\'s Display locks during the run');
    await evaluate(`window.__cursorPuts = []; const f0 = window.fetch; window.fetch = (u, o) => { if (String(u).endsWith('/runtime-settings') && o?.method === 'PUT') window.__cursorPuts.push(JSON.parse(o.body)); return f0(u, o); }`);
    const live = await geometry();
    assert.deepEqual(live.disabled, [false, false, false, null], 'Cursor and Scale stay enabled while the app runs');
    const liveValue = async (key: 'cursor' | 'cursorScale', value: unknown) => {
      const current = () => f.server.panel.runtimeSettings('launcher')?.cursor?.[key];
      for (let i = 0; i < 100 && current() !== value; i++) await sleep(50);
      assert.equal(current(), value);
    };
    await choose('ring'); await liveValue('cursor', 'ring');
    await until(`!!document.querySelector('#component-settings .cursor-preview .dropdown-btn')`);
    assert.equal(await evaluate(`document.querySelector('#component-settings .cursor-preview .dropdown-btn').disabled`), false, 'Ring\'s style stays enabled while the app runs');
    await evaluate(`(() => { const i = document.querySelector('#component-settings [name="cursorDot"]'); i.value = 'on'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`); await liveValue('cursor', 'ring-dot');
    await slide(1.5); await liveValue('cursorScale', 1.5);
    assert.deepEqual(await evaluate('window.__cursorPuts'), [
      { run: run.startedMs, cursor: { cursor: 'ring' } }, { run: run.startedMs, cursor: { cursor: 'ring-dot' } },
      { run: run.startedMs, cursor: { cursorScale: 1.5 } },
    ]);
    assert.deepEqual(f.server.panel.runtimeSettings('launcher')?.cursor, { cursor: 'ring-dot', cursorScale: 1.5 });
    await saved('cursor', 'system'); await saved('cursorScale', 5);
    // The running app's read is scoped to its run: a bare project id gets nothing.
    assert.equal((await f.request('GET', '/api/app-cursor?project=launcher')).status, 404);
    const idle = { ...run, phase: 'idle' };
    (f.server.panel.runner as any).s = idle; f.server.hub.send('run', idle);
  });
});
