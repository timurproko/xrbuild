import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Cursor is the app's own setting: a MOUSE section after RUN while Mouse is a Run input. The first column holds the Cursor
// dropdown (one Ring entry) and, at the column's end, the cursor the run shows (whole, no tile, centred on the dropdown's
// row); Ring's Dot switch opens the second column. Ring with Dot is stored as ring-dot.
test("Settings' MOUSE section: per app, only with Mouse; Cursor, its preview, then Dot for Ring", { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // The person's 125% zoom on a 1920 x 1080 screen.
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async (id: string) => {
      await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('#component-settings')`);
      await evaluate(`localStorage.setItem('panel.selected', ${JSON.stringify(id)}); document.querySelector('[data-id="${id}"]')?.click()`);
      await until(`!!document.querySelector('#component-settings [data-settings-section="run"]') && !document.querySelector('#component-settings [aria-busy="true"]')`);
    };
    const choose = async (value: string) => {
      await evaluate(`(() => { const input = document.querySelector('#component-settings [name="cursor"]'); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    };
    const stored = async (id: string) => (await f.get(id)).manifest.cursor;
    const savedAs = async (id: string, value: string | undefined) => { for (let i = 0; i < 100 && await stored(id) !== value; i++) await sleep(50); assert.equal(await stored(id), value, `${id} stores ${value}`); };
    const dot = `document.querySelector('#component-settings [name="cursorDot"]')`;
    // The preview: which cursor it draws, whether the drawing is whole (no opaque pixel on the image's edge), and where it
    // sits against the dropdown box (its centre on the box's centre) and against Dot (after it).
    const preview = async () => await evaluate(`(async () => {
      const shown = document.querySelector('#component-settings .cursor-preview'), img = shown?.querySelector('img'), box = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown').querySelector('.dropdown-btn').getBoundingClientRect();
      if (!img) return null;
      await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const data = x.getImageData(0, 0, c.width, c.height).data, alpha = (px, py) => data[(py * c.width + px) * 4 + 3];
      let edge = 0, ink = 0; for (let py = 0; py < c.height; py++) for (let px = 0; px < c.width; px++) { const a = alpha(px, py); if (a > 8) { ink++; if (px === 0 || py === 0 || px === c.width - 1 || py === c.height - 1) edge++; } }
      const r = img.getBoundingClientRect(), s = getComputedStyle(shown), tile = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0;
      return { style: shown.dataset.cursorPreview, image: img.getAttribute('src'), ink, edge, tile, centre: (r.top + r.height / 2) - (box.top + box.height / 2), dropWidth: box.width, slot: shown.querySelector('.cursor-preview-mark').getBoundingClientRect().left, previewRight: r.right, fieldRight: shown.closest('.cursor-preview-field').getBoundingClientRect().right,
        caption: shown.closest('.cursor-preview-field').textContent.trim() + (shown.closest('.cursor-preview-field').querySelector('[class*="badge"], [class*="caption"]') ? 'badge' : ''), help: !!document.querySelector('#component-settings .cursor-settings-group .xrb-help') }; })()`) as any;
    let layout: any;
    const previewIs = async (style: string) => {
      await until(`document.querySelector('#component-settings .cursor-preview')?.dataset.cursorPreview === '${style}' && !!document.querySelector('#component-settings .cursor-preview img')`, `the preview shows ${style}`);
      const shown = await preview();
      assert.equal(shown.caption, '', `${style}: the cursor alone, no caption or badge (Auto too)`);
      assert.equal(shown.help, false, `${style}: no description text`);
      assert.equal(shown.tile, false, `${style}: no tile behind the cursor`);
      assert.ok(shown.ink > 30 && shown.edge === 0, `${style}: the cursor is drawn whole (${shown.ink} drawn pixels, ${shown.edge} on the edge)`);
      assert.ok(Math.abs(shown.centre) <= 0.5, `${style}: centred on the dropdown's row (${shown.centre})`);
      // The row never moves: one dropdown width and one preview place for every option, Dot or not.
      layout ??= shown;
      for (const key of ['dropWidth', 'slot', 'fieldRight']) assert.ok(Math.abs(shown[key] - layout[key]) <= 0.5, `${style}: ${key} stays (${shown[key]} vs ${layout[key]})`);
      return shown;
    };

    await open('launcher');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#component-settings .component-settings-group h2')].map(h => h.textContent)`), ['Run', 'Mouse', 'Hands', 'UI Kit'], 'MOUSE follows RUN');
    const choices = await evaluate(`(() => { const d = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown'); return { options: d.dataset.options.split('|'), disabled: d.dataset.disabled ?? '', labels: JSON.parse(d.dataset.labels) }; })()`) as any;
    assert.deepEqual(choices.options, ['auto', 'system', 'ring', 'arrow'], 'Auto, System, one Ring entry and Arrow; no Ring with dot');
    assert.equal(choices.disabled, '', 'no option is disabled');
    assert.deepEqual(choices.labels, { auto: 'Auto', system: 'System', ring: 'Ring', arrow: 'Arrow' });
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'auto', 'unset shows the runtime default, Auto');
    assert.equal(await evaluate(`!!${dot}`), false, 'no Dot for Auto');
    // Auto on a desktop display shows the cursor it resolves to, the system pointer, with no caption.
    await previewIs('system');

    // Ring: the dropdown and the preview fill the first column; Dot, off, opens the second, where UI KIT's Color is. Stored as ring.
    await choose('ring'); await savedAs('launcher', 'ring');
    await until(`!!${dot}`, 'Dot shows for Ring');
    const ring = await previewIs('ring');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').closest('.xrb-field-label').firstChild.textContent.trim()`), 'Cursor');
    assert.equal(await evaluate(`document.querySelector('#settings-cursor-dot-label').textContent`), 'Dot');
    assert.equal(await evaluate(`${dot}.checked`), false);
    assert.equal(await evaluate(`!!${dot}.closest('.settings-debug-switch')?.querySelector('.xrb-switch')`), true, 'the Debug Overlay switch control');
    await evaluate(`(() => { const t = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]'); if (t.value !== 'accent') { t.value = 'accent'; t.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    await until(`!!document.querySelector('[name="componentSettings.bundled:ui-kit.accentColor"]')`, 'Color shows for the accent theme');
    const cell = (selector: string) => `(() => { let c = document.querySelector('${selector}'); while (c.parentElement && !c.parentElement.classList.contains('settings-grid')) c = c.parentElement; return c.getBoundingClientRect(); })()`;
    const row = await evaluate(`(() => { const p = document.querySelector('#component-settings .cursor-preview img').getBoundingClientRect(), b = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown').querySelector('.dropdown-btn').getBoundingClientRect(), tb = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]').closest('.dropdown').querySelector('.dropdown-btn').getBoundingClientRect(), c = ${cell('#component-settings [name="cursor"]')}, d = ${cell('#settings-cursor-dot')}, t = ${cell('[name="componentSettings.bundled:ui-kit.theme"]')}, k = ${cell('[name="componentSettings.bundled:ui-kit.accentColor"]')};
      return { previewRight: p.right, columnRight: t.right, themeRight: tb.right, gap: p.left - b.right, dropLeft: b.left, themeLeft: tb.left, cursorLeft: c.left, columnLeft: t.left, dotLeft: d.left, colorLeft: k.left, dotFieldLeft: document.querySelector('#settings-cursor-dot-label').getBoundingClientRect().left }; })()`) as any;
    // The drawn preview ends exactly where Theme's dropdown ends; the Cursor dropdown starts with it and stops a normal gap
    // (the slot's spare pixels, under 3, included) before the cursor.
    assert.ok(Math.abs(row.previewRight - row.themeRight) <= 0.5 && Math.abs(row.themeRight - row.columnRight) <= 0.5, `the preview ends on the other dropdowns' right edge (${JSON.stringify(row)})`);
    assert.ok(Math.abs(row.dropLeft - row.themeLeft) <= 0.5 && Math.abs(row.cursorLeft - row.columnLeft) <= 0.5 && row.gap >= 11.5 && row.gap <= 18.5, `the Cursor dropdown fills the column up to a normal gap (${JSON.stringify(row)})`);
    assert.ok(Math.abs(row.dotLeft - row.colorLeft) <= 0.5 && Math.abs(row.dotFieldLeft - row.colorLeft) <= 0.5, `Dot starts where Color starts (${JSON.stringify(row)})`);

    // Dot on: ring-dot, and the preview shows the dot. Ring -> System -> Arrow -> Ring keeps the Dot choice.
    await evaluate(`${dot}.click()`); await savedAs('launcher', 'ring-dot');
    const ringDot = await previewIs('ring-dot');
    assert.notEqual(ringDot.image, ring.image, 'the dot shows in the preview');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'ring', 'ring-dot shows as Ring');
    await choose('system'); await savedAs('launcher', 'system');
    await until(`!${dot}`, 'Dot hides for System');
    const system = await previewIs('system');
    await choose('arrow'); await savedAs('launcher', 'arrow');
    await until(`!${dot}`, 'Dot hides for Arrow');
    const arrow = await previewIs('arrow');
    assert.notEqual(arrow.image, system.image, 'Arrow and System look different');
    await choose('ring'); await savedAs('launcher', 'ring-dot');
    await until(`${dot}?.checked === true`, 'Dot is remembered');

    // Per app: another app keeps its own value.
    await open('plain');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'auto');
    await choose('ring'); await savedAs('plain', 'ring');
    assert.equal(await stored('launcher'), 'ring-dot', 'the other app keeps its cursor');
    await open('launcher');
    assert.equal(await evaluate(`${dot}?.checked`), true);

    // Auto on a 3D panel display resolves to the scene arrow.
    await open('plain');
    let p = await f.get('plain');
    await choose('auto'); await savedAs('plain', 'auto');
    assert.equal((await f.request('PUT', '/api/projects/plain/manifest', { manifest: { ...(p = await f.get('plain')).manifest, display: 'stereo-panel' }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
    await open('plain');
    await previewIs('arrow');

    // Without Mouse in the Run inputs there is no MOUSE section.
    p = await f.get('plain');
    const put = await f.request('PUT', '/api/projects/plain/manifest', { manifest: { ...p.manifest, inputs: ['keyboard', 'hand'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    await open('plain');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings .cursor-settings-group')`), false, 'no MOUSE section without Mouse');

    // The global Settings page has no Cursor.
    await navigate(`${f.server.url}settings/`, `!!document.querySelector('#panel-appearance')`);
    assert.equal(await evaluate(`!!document.querySelector('#app-preferences, [name="cursor"]')`), false);
  });
});
