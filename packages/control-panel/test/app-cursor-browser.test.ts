import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Cursor is the app's own setting: a MOUSE section after RUN while Mouse is a Run input, with one Ring entry and a Dot
// switch beside it (where UI KIT's Color sits beside Theme). Ring with Dot is stored as ring-dot.
test("Settings' MOUSE section: per app, only with Mouse, one Ring entry with a Dot switch beside it", { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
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

    await open('launcher');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#component-settings .component-settings-group h2')].map(h => h.textContent)`), ['Run', 'Mouse', 'Hands', 'UI Kit'], 'MOUSE follows RUN');
    const choices = await evaluate(`(() => { const d = document.querySelector('#component-settings [name="cursor"]').closest('.dropdown'); return { options: d.dataset.options.split('|'), labels: JSON.parse(d.dataset.labels) }; })()`) as any;
    assert.deepEqual(choices.options, ['auto', 'system', 'ring', 'arrow'], 'Auto, System, one Ring entry and Arrow; no Ring with dot');
    assert.ok(!Object.values(choices.labels).some((label: any) => /dot/i.test(label)), JSON.stringify(choices.labels));
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'auto', 'unset shows the runtime default, Auto');
    assert.equal(await evaluate(`!!${dot}`), false, 'no Dot for Auto');
    assert.deepEqual(choices.labels, { auto: 'Auto', system: 'System', ring: 'Ring', arrow: 'Arrow' });

    // Ring: the Dot switch shows beside Cursor, off; Ring is stored as ring.
    await choose('ring'); await savedAs('launcher', 'ring');
    await until(`!!${dot}`, 'Dot shows for Ring');
    const labels = await evaluate(`[...document.querySelectorAll('#component-settings .cursor-settings-group .settings-grid > *')].map(cell => (cell.matches('.xrb-field-label') ? cell : cell.querySelector('.xrb-field-label'))?.firstChild?.textContent.trim())`) as string[];
    assert.deepEqual(labels, ['Cursor', 'Dot'], 'the dropdown reads Cursor; the switch keeps Dot');
    assert.equal(await evaluate(`${dot}.checked`), false);
    // Dot sits beside Cursor as Color sits beside Theme in UI KIT: the same offset from the first field, the same row.
    await evaluate(`(() => { const t = document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]'); if (t.value !== 'accent') { t.value = 'accent'; t.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    await until(`!!document.querySelector('[name="componentSettings.bundled:ui-kit.accentColor"]')`, 'Color shows for the accent theme');
    const pair = (first: string, second: string) => `(() => { const cell = e => { let c = e; while (c.parentElement && !c.parentElement.classList.contains('settings-grid')) c = c.parentElement; return c.getBoundingClientRect(); }, a = cell(document.querySelector('${first}')), b = cell(document.querySelector('${second}'));
      return { dx: b.left - a.left, dy: b.top - a.top, width: a.width }; })()`;
    const cursorPair = await evaluate(pair('#component-settings [name="cursor"]', '#component-settings [name="cursorDot"]')) as any;
    const kitPair = await evaluate(pair('[name="componentSettings.bundled:ui-kit.theme"]', '[name="componentSettings.bundled:ui-kit.accentColor"]')) as any;
    assert.ok(Math.abs(cursorPair.dx - kitPair.dx) <= 0.5 && Math.abs(cursorPair.dy - kitPair.dy) <= 0.5 && cursorPair.dx > 0, `Dot is placed as Color is (${JSON.stringify(cursorPair)} vs ${JSON.stringify(kitPair)})`);
    assert.equal(await evaluate(`!!${dot}.closest('.settings-debug-switch')?.querySelector('.xrb-switch')`), true, 'the Debug Overlay switch control');

    // Dot on: ring-dot. Ring -> System -> Arrow -> Ring keeps the Dot choice.
    await evaluate(`${dot}.click()`); await savedAs('launcher', 'ring-dot');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'ring', 'ring-dot shows as Ring');
    await choose('system'); await savedAs('launcher', 'system');
    await until(`!${dot}`, 'Dot hides for System');
    await choose('arrow'); await savedAs('launcher', 'arrow');
    await until(`!${dot}`, 'Dot hides for Arrow');
    await choose('ring'); await savedAs('launcher', 'ring-dot');
    await until(`${dot}?.checked === true`, 'Dot is remembered');

    // Per app: another app keeps its own value.
    await open('plain');
    assert.equal(await evaluate(`document.querySelector('#component-settings [name="cursor"]').value`), 'auto');
    await choose('ring'); await savedAs('plain', 'ring');
    assert.equal(await stored('launcher'), 'ring-dot', 'the other app keeps its cursor');
    await open('launcher');
    assert.equal(await evaluate(`${dot}?.checked`), true);

    // Without Mouse in the Run inputs there is no MOUSE section.
    const p = await f.get('plain');
    const put = await f.request('PUT', '/api/projects/plain/manifest', { manifest: { ...p.manifest, inputs: ['keyboard', 'hand'] }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    await open('plain');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings .cursor-settings-group')`), false, 'no MOUSE section without Mouse');

    // The global Settings page has no Cursor.
    await navigate(`${f.server.url}settings/`, `!!document.querySelector('#panel-appearance')`);
    assert.equal(await evaluate(`!!document.querySelector('#app-preferences, [name="cursor"]')`), false);
  });
});
