import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { IMPORT_MAP, serveUiFile } from './helpers/ui-files.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];
const ui = path.resolve(import.meta.dirname, '../ui');
/** The production modules and styles, inside the dialog's own class; the requests are stand-ins. */
async function dialogPage() {
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url!, 'http://localhost').pathname;
      if (pathname === '/') {
        res.setHeader('content-type', 'text/html');
        res.end('<!doctype html><meta charset="utf-8">' + IMPORT_MAP + '<link rel="stylesheet" href="/design-system/design-system.css"><link rel="stylesheet" href="/pages/style.css"><link rel="stylesheet" href="/features/hands/hands.css"><dialog open class="xrb-dialog hands-adjust-dialog" style="width:420px"><section class="xrb-sidebar-section"><div class="hands-adjust-mesh xrb-stack" id="layers"></div></section></dialog>'); return;
      }
      await serveUiFile(res, ui, pathname);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  return { url: `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, close: () => new Promise<void>(resolve => server.close(() => resolve())) };
}
/**
 * Defines `window.store(kind, initial)`, a stand-in for the correction or mesh requests, and `window.mount()`, which mounts the
 * Layers tab on `window.mesh` and `window.correction`. The stand-in follows the server's rules: a layer is added at the end or
 * updated where it stands, `selected: null` removes the layer named by `layer`, and `order` names every layer in its new order.
 */
const STAND_INS = `
  const plugin = (owner, id, label, extra = {}) => ({ owner, id, label, available: true, reason: 'Available', declaration: { version: 2, settingsVersion: 1, capabilities: [], settings: [] }, ...extra });
  const keyOf = key => key.owner + '/' + key.id;
  window.store = (kind, initial = null) => {
    const plugins = kind === 'mesh' ? [plugin('workspace:soma', 'surface', 'SOMA hand mesh', initial?.setup ? { setup: { runtime: 'soma' }, needsSetup: true } : {}), plugin('workspace:mano', 'surface', 'MANO hand mesh')]
      : [plugin('core', 'experimental-refiner', 'Smoothing'), plugin('core', 'constraints', 'Constraints')];
    const empty = kind === 'mesh' ? { version: 1, selected: null, settings: {}, enabled: true } : { version: 2, layers: [] };
    let snapshot = { revision: 'a'.repeat(64), registryRevision: 'registry', plugins, choice: initial?.choice ?? empty, running: false, delivery: null };
    const saves = [], self = { saves, refuse: false };
    return Object.assign(self, { load: async () => structuredClone(snapshot), save: async body => {
      saves.push(structuredClone(body));
      if (body.order && self.refuse) throw Object.assign(new Error('Skeleton layers changed; reload before reordering'), { status: 409 });
      const revision = String.fromCharCode(97 + saves.length).repeat(64);
      if (kind === 'mesh') snapshot = { ...snapshot, revision, choice: { ...snapshot.choice, selected: body.selected ?? null } };
      else if (body.order) snapshot = { ...snapshot, revision, choice: { version: 2, layers: body.order.map(key => snapshot.choice.layers.find(l => keyOf(l.key) === key)) } };
      else {
        const key = body.selected ?? body.layer, at = snapshot.choice.layers.findIndex(l => l.key.id === key.id), layers = snapshot.choice.layers.filter(l => l.key.id !== key.id);
        if (body.selected) layers.splice(at < 0 ? layers.length : at, 0, { key, enabled: true, settings: null });
        snapshot = { ...snapshot, revision, choice: { version: 2, layers } };
      }
      return structuredClone(snapshot);
    }, retry: async () => ({ delivery: null }) });
  };
  window.mount = async () => {
    const { mountHandLayers } = await import('/features/hands/hands-layers.js');
    window.shown = []; window.skeletonShown = []; window.lastPlace = [];
    window.layers = mountHandLayers(document.querySelector('#layers'), {
      mesh: { pollMs: 0, load: mesh.load, save: mesh.save, retry: mesh.retry, onLayer: layer => shown.push(layer?.label ?? null) },
      correction: { pollMs: 0, load: correction.load, save: correction.save, retry: correction.retry, onLayer: (layer, layers) => { skeletonShown.push(layer?.label ?? null); lastPlace.push(layers.last); } },
    });
  };
  window.remount = async () => { layers.dispose(); document.querySelector('#layers').replaceChildren(); await mount(); };
`;
const setUp = (browser: Browser, stores: string) => browser.evaluate(`(async () => {
  ${STAND_INS}
  const { installDropdowns } = await import('/design-system/design-system.js');
  installDropdowns(document);
  ${stores}
  await mount();
})()`);
const visible = (selector: string) => `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; })()`;
async function until<T>(read: () => Promise<T>, check: (value: T) => boolean, what: string): Promise<T> {
  let last: T | undefined;
  for (let i = 0; i < 60; i++) { last = await read(); if (check(last)) return last; await sleep(100); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
}

test('the Hands dialog Layers tab adds and removes both skeleton layers and a hand mesh like the Hands page', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const page = await dialogPage();
  try {
    await withBrowser(async browser => {
      await browser.navigate(page.url, "!!document.querySelector('#layers')");
      await setUp(browser, `window.mesh = store('mesh'); window.correction = store('correction');`);
      const state = () => browser.evaluate(`({ picker: ${visible('#hands-layer-picker')}, button: document.querySelector('#hands-layer-picker .dropdown-btn').textContent.trim(), empty: ${visible('#hands-layers-empty')}, none: ${visible('#hands-post-empty')},
        mesh: ${visible('[data-mesh-layer]')} ? document.querySelector('[data-mesh-layer-title]').textContent : null, filter: ${visible('#hands-correction-root [data-correction-layer]')} ? document.querySelector('#hands-correction-root [data-correction-layer-title]').textContent : null,
        constraints: ${visible('#hands-constraints-root [data-correction-layer]')} ? document.querySelector('#hands-constraints-root [data-correction-layer-title]').textContent : null,
        greyed: (document.querySelector('#hands-layer-picker').dataset.disabled || '').split('|').filter(Boolean),
        ownPickers: ${visible('[data-mesh-layers]')} || ${visible('[data-correction-layers]')}, groups: JSON.parse(document.querySelector('#hands-layer-picker').dataset.groups) })`);
      const wait = (check: (value: any) => boolean, what: string) => until(state, check, what);
      const start = await wait(value => value.picker && value.empty, 'a preset without layers shows the picker and the empty note');
      assert.deepEqual({ ...start, groups: Object.values(start.groups) }, { picker: true, button: 'Add layer', empty: true, none: false, mesh: null, filter: null, constraints: null, greyed: [], ownPickers: false, groups: ['Skeleton', 'Skeleton', 'Hand mesh', 'Hand mesh'] });
      const pick = (key: string) => browser.evaluate(`(() => { const value = document.querySelector('#hands-layer-value'); value.value = ${JSON.stringify(key)}; value.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await pick('workspace:soma/surface');
      const added = await wait(value => value.mesh === 'SOMA' && !value.empty, 'the hand mesh card appears, named without "hand mesh" under its heading');
      assert.equal(added.button, 'Add layer', 'the picker keeps offering more layers');
      assert.deepEqual(await browser.evaluate(`mesh.saves.map(body => body.selected)`), [{ owner: 'workspace:soma', id: 'surface' }], 'the choice is saved');
      assert.equal(await browser.evaluate(visible('[data-mesh-layer-remove]')), true, 'the card can be removed in the dialog');
      await pick('core/experimental-refiner');
      await wait(value => value.filter === 'Smoothing' && value.constraints === null, 'the Smoothing card appears');
      assert.deepEqual(await browser.evaluate(`correction.saves.map(body => body.selected)`), [{ owner: 'core', id: 'experimental-refiner' }]);
      await pick('core/constraints');
      const both = await wait(value => value.constraints === 'Constraints', 'picking Constraints adds its card beside Smoothing');
      assert.equal(both.filter, 'Smoothing', 'Smoothing stays');
      assert.deepEqual(both.greyed, ['core/experimental-refiner', 'core/constraints'], 'an added skeleton layer is greyed in the picker');
      assert.equal(await browser.evaluate(`skeletonShown.at(-1)`), 'Constraints', 'the Display row takes the last enabled skeleton layer');
      await browser.evaluate(`document.querySelector('[data-mesh-layer-remove]').click()`);
      await wait(value => value.mesh === null && value.filter === 'Smoothing', 'removing the hand mesh keeps the filter');
      assert.equal(await browser.evaluate(`mesh.saves.at(-1).selected`), null, 'the removal is saved');
      assert.deepEqual(await browser.evaluate(`shown.filter((label, index, all) => label !== all[index - 1])`), [null, 'SOMA hand mesh', null], 'the Display row hears each change');
      await browser.evaluate(`document.querySelector('#hands-constraints-root [data-correction-layer-remove]').click()`);
      await wait(value => value.constraints === null && value.filter === 'Smoothing', 'removing Constraints keeps Smoothing');
      assert.equal(await browser.evaluate(`skeletonShown.at(-1)`), 'Smoothing', 'the Display row falls back to the remaining layer');
      await browser.evaluate(`document.querySelector('#hands-correction-root [data-correction-layer-remove]').click()`);
      await wait(value => value.filter === null && value.empty, 'with the last layer removed the empty note is back');
      await browser.evaluate('layers.dispose()');
    });
  } finally { await page.close(); }
});

// Intent: skeleton cards are dragged (or moved with the grip's arrow keys) into the order they run in, every card collapses
// and stays collapsed, and the cards sit under a heading for each layer type, each status chip before its Install button.
test('the Hands dialog Layers tab groups the cards, saves the dragged skeleton order and remembers collapsed cards', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const page = await dialogPage();
  try {
    await withBrowser(async browser => {
      await browser.navigate(page.url, "!!document.querySelector('#layers')");
      await browser.evaluate(`localStorage.clear()`);
      await setUp(browser, `
        const layer = id => ({ key: { owner: 'core', id }, enabled: true, settings: null });
        window.mesh = store('mesh', { setup: true, choice: { version: 1, selected: { owner: 'workspace:soma', id: 'surface' }, settings: {}, enabled: true } });
        window.correction = store('correction', { choice: { version: 2, layers: [layer('experimental-refiner'), layer('constraints')] } });`);
      const tab = () => browser.evaluate(`(() => {
        const shown = e => !!e && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
        const card = root => document.querySelector(root + ' :is([data-correction-layer], [data-mesh-layer])');
        const describe = root => { const c = card(root); return shown(c) ? { title: c.querySelector('strong').textContent, group: c.closest('[data-layer-group]').dataset.layerGroup,
          header: [...c.querySelector('.hands-mesh-layer-header').children].filter(shown).map(e => e.textContent.trim() || e.getAttribute('aria-label') || e.className),
          collapsed: c.hasAttribute('data-collapsed'), body: shown(c.querySelector('[data-layer-body]')), expanded: c.querySelector('[data-layer-collapse]').getAttribute('aria-expanded'),
          grip: shown(c.querySelector('[data-layer-grip]')) } : null; };
        return { headings: [...document.querySelectorAll('.hands-layer-group-title')].filter(shown).map(e => e.textContent),
          order: [...document.querySelectorAll('[data-layer-group="skeleton"] [data-correction-layer]')].filter(shown).map(c => c.querySelector('strong').textContent),
          smoothing: describe('#hands-correction-root'), constraints: describe('#hands-constraints-root'), mesh: describe('#hands-postprocessing-root'),
          stored: JSON.parse(localStorage.getItem('xrb.handsLayersCollapsed') ?? '[]') };
      })()`);
      const saves = () => browser.evaluate(`correction.saves.filter(body => body.order).map(body => body.order)`) as Promise<string[][]>;
      const start = await until(tab, value => !!value.smoothing && !!value.constraints && !!value.mesh && value.mesh.header.includes('Prerequisite'), 'both skeleton cards and the mesh card show');
      assert.deepEqual(start.headings, ['Skeleton', 'Hand mesh'], 'a heading for each layer type');
      assert.deepEqual([start.smoothing!.group, start.constraints!.group, start.mesh!.group], ['skeleton', 'skeleton', 'mesh']);
      assert.deepEqual(start.order, ['Smoothing', 'Constraints'], 'skeleton cards stand in the saved run order');
      assert.equal(start.mesh!.title, 'SOMA', 'the hand mesh card takes the layer\'s own name under the Hand mesh heading');
      assert.deepEqual(start.mesh!.header.slice(0, 4), ['Collapse SOMA', 'SOMA', 'Prerequisite', 'Install'], 'the status chip comes first, Install after it');
      assert.deepEqual([start.smoothing!.grip, start.constraints!.grip, start.mesh!.grip], [true, true, false], 'only skeleton cards have a grip, while two of them can swap');
      // Intent, as requested: like a Debug widget's handle, the grip sits at the card's center on the header row, level with the
      // title, color, switch and remove; the title reads like a Debug widget title and truncates short of the grip. The grip must
      // not shift the chevron or title next to SOMA.
      const alignment = () => browser.evaluate(`(() => {
        const measure = root => {
          const card = document.querySelector(root + ' .hands-mesh-layer');
          const box = selector => card.querySelector(selector).getBoundingClientRect();
          const middle = rect => (rect.top + rect.bottom) / 2;
          const bounds = card.getBoundingClientRect(), grip = box('[data-layer-grip]'), chevron = box('[data-layer-collapse]'), title = box('strong');
          const row = [chevron, title, grip, box('[data-corrective-swatch]'), box('.hands-mesh-layer-switch'), box('[data-correction-layer-remove]')].map(middle);
          return { centerOffset: (grip.left + grip.right - bounds.left - bounds.right) / 2, rowSpread: Math.max(...row) - Math.min(...row),
            titleClear: grip.left - title.right, chevronInset: chevron.left - bounds.left, titleInset: title.left - bounds.left };
        };
        const mesh = document.querySelector('#hands-postprocessing-root .hands-mesh-layer'), at = selector => mesh.querySelector(selector).getBoundingClientRect();
        return [measure('#hands-correction-root'), measure('#hands-constraints-root'), { chevronInset: at('[data-layer-collapse]').left - mesh.getBoundingClientRect().left, titleInset: at('strong').left - mesh.getBoundingClientRect().left }];
      })()`) as Promise<{ centerOffset: number; rowSpread: number; titleClear: number; chevronInset: number; titleInset: number }[]>;
      const checkAlignment = async () => {
        const [smoothing, constraints, mesh] = await alignment();
        for (const [name, card] of [['Smoothing', smoothing], ['Constraints', constraints]] as const) {
          assert.ok(Math.abs(card.centerOffset) < 1, `${name}'s grip is centered on the card: ${card.centerOffset}`);
          assert.ok(card.rowSpread < 1, `${name}'s chevron, title, grip, color, switch and remove share one row: ${card.rowSpread}`);
          assert.ok(card.titleClear >= 0, `${name}'s title stops short of the grip: ${card.titleClear}`);
          assert.ok(Math.abs(card.chevronInset - mesh.chevronInset) < 1, `${name}'s chevron lines up with SOMA's`);
          assert.ok(Math.abs(card.titleInset - mesh.titleInset) < 1, `${name}'s title lines up with SOMA's`);
        }
      };
      await checkAlignment();
      // A Debug widget title: uppercase, 600 weight, .78rem, .06em letter spacing, in the muted color.
      const titleStyle = await browser.evaluate(`(() => {
        const muted = document.body.appendChild(Object.assign(document.createElement('span'), { style: 'color: var(--muted)' }));
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), expected = getComputedStyle(muted).color;
        muted.remove();
        return [...document.querySelectorAll('.hands-mesh-layer-header strong')].map(title => {
          const style = getComputedStyle(title), size = parseFloat(style.fontSize);
          return { size: size / rem, weight: style.fontWeight, transform: style.textTransform, spacing: parseFloat(style.letterSpacing) / size, muted: style.color === expected };
        });
      })()`) as { size: number; weight: string; transform: string; spacing: number; muted: boolean }[];
      assert.equal(titleStyle.length, 3);
      for (const style of titleStyle) {
        assert.deepEqual({ ...style, size: Math.round(style.size * 100) / 100, spacing: Math.round(style.spacing * 100) / 100 },
          { size: 0.78, weight: '600', transform: 'uppercase', spacing: 0.06, muted: true }, 'each layer title reads like a Debug widget title');
      }
      const long = await browser.evaluate(`(() => {
        const card = document.querySelector('#hands-constraints-root .hands-mesh-layer'), title = card.querySelector('strong'), name = title.textContent;
        title.textContent = 'Constraints from a plugin with a much longer name than the card can hold';
        const clipped = title.scrollWidth > title.clientWidth, ellipsis = getComputedStyle(title).textOverflow;
        const clear = card.querySelector('[data-layer-grip]').getBoundingClientRect().left - title.getBoundingClientRect().right;
        title.textContent = name;
        return { clipped, ellipsis, clear };
      })()`) as { clipped: boolean; ellipsis: string; clear: number };
      assert.deepEqual({ ...long, clear: long.clear >= 0 }, { clipped: true, ellipsis: 'ellipsis', clear: true }, 'a long title is cut with an ellipsis before the grip');

      // Drag Constraints by its grip onto the top half of Smoothing.
      const box = (selector: string) => browser.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`) as Promise<{ x: number; y: number; width: number; height: number }>;
      const grip = await box('#hands-constraints-root [data-layer-grip]'), target = await box('#hands-correction-root [data-correction-layer]');
      const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, to = { x: from.x, y: target.y + 6 };
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from });
      await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 8; i++) await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y + (to.y - from.y) * i / 8, button: 'left', buttons: 1 });
      assert.deepEqual(await browser.evaluate(`[document.querySelector('#hands-constraints-root [data-correction-layer]').hasAttribute('data-dragging'), document.querySelector('#hands-correction-root [data-correction-layer]').dataset.drop]`), [true, 'before'], 'the dragged card fades and the drop place is marked');
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', clickCount: 1 });
      const dragged = await until(tab, value => value.order[0] === 'Constraints', 'Constraints moves above Smoothing');
      assert.deepEqual(await saves(), [['core/constraints', 'core/experimental-refiner']], 'the new run order is saved naming every layer');
      assert.equal(await browser.evaluate(`document.querySelector('[data-drop], [data-dragging]')`), null, 'no drag mark stays');
      await until(() => browser.evaluate(`[skeletonShown.at(-1), lastPlace.at(-1)]`), value => value[0] === 'Smoothing' && value[1] === 'smoothing', 'the Display row takes Smoothing, now the last layer');
      assert.deepEqual(dragged.order, ['Constraints', 'Smoothing']);

      // The grip's arrow keys move a card one place and keep the focus on its grip.
      await browser.evaluate(`(() => { const g = document.querySelector('#hands-correction-root [data-layer-grip]'); g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); })()`);
      await until(tab, value => value.order[0] === 'Smoothing', 'ArrowUp moves Smoothing back to the top');
      assert.deepEqual((await saves()).at(-1), ['core/experimental-refiner', 'core/constraints']);
      assert.equal(await browser.evaluate(`document.activeElement === document.querySelector('#hands-correction-root [data-layer-grip]')`), true, 'the moved card\'s grip keeps the focus');
      await browser.evaluate(`document.querySelector('#hands-correction-root [data-layer-grip]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`);
      await sleep(300);
      assert.equal((await saves()).length, 2, 'the first card cannot move further up');

      // A refused reorder puts the cards back in the saved order.
      await browser.evaluate(`correction.refuse = true; document.querySelector('#hands-correction-root [data-layer-grip]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`);
      await until(() => browser.evaluate(`[...document.querySelectorAll('.xrb-toast')].map(t => t.textContent).join(' ')`), text => /Couldn't reorder the layers/.test(text), 'the refusal is shown');
      assert.deepEqual((await until(tab, value => value.order[0] === 'Smoothing', 'the cards go back')).order, ['Smoothing', 'Constraints']);
      await browser.evaluate(`correction.refuse = false`);

      // Collapsing hides a card's controls and keeps its status; the state is kept by layer and survives a remount.
      await browser.evaluate(`document.querySelector('#hands-constraints-root [data-layer-collapse]').click()`);
      const folded = await until(tab, value => !!value.constraints?.collapsed, 'Constraints collapses');
      assert.deepEqual({ ...folded.constraints, header: folded.constraints!.header.slice(0, 4) }, { title: 'Constraints', group: 'skeleton', header: ['Reorder Constraints', 'Expand Constraints', 'Constraints', 'Ready'], collapsed: true, body: false, expanded: 'false', grip: true });
      await checkAlignment();
      assert.equal(folded.smoothing!.body, true, 'the other card stays expanded');
      assert.deepEqual(folded.stored, ['core/constraints']);
      await browser.evaluate(`remount()`);
      const again = await until(tab, value => !!value.constraints && !!value.smoothing, 'the cards show again');
      assert.deepEqual([again.constraints!.collapsed, again.constraints!.body, again.smoothing!.collapsed, again.smoothing!.body], [true, false, false, true], 'a collapsed card stays collapsed');
      await browser.evaluate(`document.querySelector('#hands-constraints-root [data-layer-collapse]').click()`);
      const open = await until(tab, value => value.constraints?.collapsed === false, 'Constraints expands');
      assert.deepEqual([open.constraints!.body, open.stored], [true, []]);

      // With one skeleton card left there is nothing to reorder, and a heading without cards goes.
      await browser.evaluate(`document.querySelector('#hands-constraints-root [data-correction-layer-remove]').click()`);
      const one = await until(tab, value => value.constraints === null, 'Constraints is removed');
      assert.equal(one.smoothing!.grip, false);
      await browser.evaluate(`document.querySelector('[data-mesh-layer-remove]').click()`);
      assert.deepEqual((await until(tab, value => value.mesh === null, 'the mesh is removed')).headings, ['Skeleton']);
      await browser.evaluate('layers.dispose()');
    });
  } finally { await page.close(); }
});
