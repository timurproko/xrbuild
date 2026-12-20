import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { IMPORT_MAP, serveUiFile } from './helpers/ui-files.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('the Hands dialog Layers tab adds and removes both skeleton layers and a hand mesh like the Hands page', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  // The production modules and styles, inside the dialog's own class; the requests are stand-ins.
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url!, 'http://localhost').pathname;
      if (pathname === '/') {
        res.setHeader('content-type', 'text/html');
        res.end('<!doctype html><meta charset="utf-8">' + IMPORT_MAP + '<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/hands.css"><dialog open class="xrb-dialog hands-adjust-dialog" style="width:420px"><section class="xrb-sidebar-section"><div class="hands-adjust-mesh xrb-stack" id="layers"></div></section></dialog>'); return;
      }
      await serveUiFile(res, ui, pathname);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('#layers')");
      await browser.evaluate(`(async () => {
        const { mountHandLayers } = await import('/hands-layers.js');
        const { installDropdowns } = await import('/design-system.js');
        installDropdowns(document);
        const plugin = (owner, id, label) => ({ owner, id, label, available: true, reason: 'Available', declaration: { version: 2, settingsVersion: 1, capabilities: [], settings: [] } });
        const store = kind => {
          const plugins = kind === 'mesh' ? [plugin('workspace:soma', 'surface', 'SOMA hand mesh'), plugin('workspace:mano', 'surface', 'MANO hand mesh')] : [plugin('core', 'experimental-refiner', 'Smoothing'), plugin('core', 'constraints', 'Constraints')];
          const empty = kind === 'mesh' ? { version: 1, selected: null, settings: {}, enabled: true } : { version: 2, layers: [] };
          let snapshot = { revision: 'a'.repeat(64), registryRevision: 'registry', plugins, choice: empty, running: false, delivery: null };
          const saves = [];
          return { saves, load: async () => structuredClone(snapshot), save: async body => {
            saves.push(structuredClone(body));
            const revision = String.fromCharCode(97 + saves.length).repeat(64);
            if (kind === 'mesh') snapshot = { ...snapshot, revision, choice: { ...snapshot.choice, selected: body.selected ?? null } };
            else {
              // Server rule stand-in: a layer is added or updated by its key; selected null removes the layer named by body.layer.
              const key = body.selected ?? body.layer, layers = snapshot.choice.layers.filter(l => l.key.id !== key.id);
              if (body.selected) layers.push({ key, enabled: true, settings: null });
              layers.sort((a, b) => (a.key.id === 'constraints') - (b.key.id === 'constraints'));
              snapshot = { ...snapshot, revision, choice: { version: 2, layers } };
            }
            return structuredClone(snapshot);
          }, retry: async () => ({ delivery: null }) };
        };
        window.mesh = store('mesh'); window.correction = store('correction'); window.shown = []; window.skeletonShown = [];
        window.layers = mountHandLayers(document.querySelector('#layers'), {
          mesh: { pollMs: 0, load: mesh.load, save: mesh.save, retry: mesh.retry, onLayer: layer => shown.push(layer?.label ?? null) },
          correction: { pollMs: 0, load: correction.load, save: correction.save, retry: correction.retry, onLayer: layer => skeletonShown.push(layer?.label ?? null) },
        });
      })()`);
      const visible = (selector: string) => `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; })()`;
      const state = () => browser.evaluate(`({ picker: ${visible('#hands-layer-picker')}, button: document.querySelector('#hands-layer-picker .dropdown-btn').textContent.trim(), empty: ${visible('#hands-layers-empty')}, none: ${visible('#hands-post-empty')},
        mesh: ${visible('[data-mesh-layer]')} ? document.querySelector('[data-mesh-layer-title]').textContent : null, filter: ${visible('#hands-correction-root [data-correction-layer]')} ? document.querySelector('#hands-correction-root [data-correction-layer-title]').textContent : null,
        constraints: ${visible('#hands-constraints-root [data-correction-layer]')} ? document.querySelector('#hands-constraints-root [data-correction-layer-title]').textContent : null,
        greyed: (document.querySelector('#hands-layer-picker').dataset.disabled || '').split('|').filter(Boolean),
        ownPickers: ${visible('[data-mesh-layers]')} || ${visible('[data-correction-layers]')}, groups: JSON.parse(document.querySelector('#hands-layer-picker').dataset.groups) })`);
      const until = async (check: (value: any) => boolean, what: string) => {
        let last: any;
        for (let i = 0; i < 60; i++) { last = await state(); if (check(last)) return last; await sleep(100); }
        assert.fail(`${what}: ${JSON.stringify(last)}`);
      };
      const start = await until(value => value.picker && value.empty, 'a preset without layers shows the picker and the empty note');
      assert.deepEqual({ ...start, groups: Object.values(start.groups) }, { picker: true, button: 'Add layer', empty: true, none: false, mesh: null, filter: null, constraints: null, greyed: [], ownPickers: false, groups: ['Skeleton', 'Skeleton', 'Hand mesh', 'Hand mesh'] });
      const pick = (key: string) => browser.evaluate(`(() => { const value = document.querySelector('#hands-layer-value'); value.value = ${JSON.stringify(key)}; value.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await pick('workspace:soma/surface');
      const added = await until(value => value.mesh === 'SOMA hand mesh' && !value.empty, 'the hand mesh card appears');
      assert.equal(added.button, 'Add layer', 'the picker keeps offering more layers');
      assert.deepEqual(await browser.evaluate(`mesh.saves.map(body => body.selected)`), [{ owner: 'workspace:soma', id: 'surface' }], 'the choice is saved');
      assert.equal(await browser.evaluate(visible('[data-mesh-layer-remove]')), true, 'the card can be removed in the dialog');
      await pick('core/experimental-refiner');
      await until(value => value.filter === 'Smoothing' && value.constraints === null, 'the Smoothing card appears');
      assert.deepEqual(await browser.evaluate(`correction.saves.map(body => body.selected)`), [{ owner: 'core', id: 'experimental-refiner' }]);
      await pick('core/constraints');
      const both = await until(value => value.constraints === 'Constraints', 'picking Constraints adds its card beside Smoothing');
      assert.equal(both.filter, 'Smoothing', 'Smoothing stays');
      assert.deepEqual(both.greyed, ['core/experimental-refiner', 'core/constraints'], 'an added skeleton layer is greyed in the picker');
      assert.equal(await browser.evaluate(`skeletonShown.at(-1)`), 'Constraints', 'the Display row takes the last enabled skeleton layer');
      await browser.evaluate(`document.querySelector('[data-mesh-layer-remove]').click()`);
      await until(value => value.mesh === null && value.filter === 'Smoothing', 'removing the hand mesh keeps the filter');
      assert.equal(await browser.evaluate(`mesh.saves.at(-1).selected`), null, 'the removal is saved');
      assert.deepEqual(await browser.evaluate(`shown.filter((label, index, all) => label !== all[index - 1])`), [null, 'SOMA hand mesh', null], 'the Display row hears each change');
      await browser.evaluate(`document.querySelector('#hands-constraints-root [data-correction-layer-remove]').click()`);
      await until(value => value.constraints === null && value.filter === 'Smoothing', 'removing Constraints keeps Smoothing');
      assert.equal(await browser.evaluate(`skeletonShown.at(-1)`), 'Smoothing', 'the Display row falls back to the remaining layer');
      await browser.evaluate(`document.querySelector('#hands-correction-root [data-correction-layer-remove]').click()`);
      await until(value => value.filter === null && value.empty, 'with the last layer removed the empty note is back');
      await browser.evaluate('layers.dispose()');
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
