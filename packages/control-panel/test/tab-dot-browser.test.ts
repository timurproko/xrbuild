import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';

// One tab dot for every tab strip: text tabs (the Hands dialog) and icon tabs (the Hands page's icon row). The Layers
// tab shows the amber dot exactly while a layer's Prerequisite chip shows, also while another tab is selected.
test('the Layers tab dot follows the Prerequisite chip on text and icon tabs', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/hands.css">
<div class="xrb-tabs" role="tablist" id="text-tabs"><button type="button" class="xrb-tab" role="tab" aria-selected="true">Transform</button><button type="button" class="xrb-tab" role="tab" aria-selected="false">Display</button><button type="button" class="xrb-tab" role="tab" aria-selected="false" id="text-layers">Layers</button></div>
<div class="xrb-tabs" role="tablist" id="icon-tabs" data-icon-tabs><button type="button" class="xrb-tab" role="tab" aria-selected="true" aria-label="Setup"><span class="xrb-tab-icon" data-xrb-icon="settings"></span><span class="xrb-tab-label">Setup</span></button><button type="button" class="xrb-tab" role="tab" aria-selected="false" aria-label="Layers" id="icon-layers"><span class="xrb-tab-icon" data-xrb-icon="layers"></span><span class="xrb-tab-label">Layers</span></button></div>
<section style="width:420px"><div id="layers"></div></section>`;
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url!, 'http://localhost').pathname;
      if (pathname === '/') { res.setHeader('content-type', 'text/html'); res.end(page); return; }
      const file = path.resolve(ui, '.' + pathname);
      if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
      res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/css');
      res.end(await fs.readFile(file));
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('#layers')");
      await browser.evaluate(`(async () => {
        const { mountHandLayers } = await import('/hands-layers.js');
        const { installDropdowns, installIcons, setTabDot } = await import('/design-system.js');
        installDropdowns(document); installIcons(document);
        window.setTabDot = setTabDot;
        const soma = { owner: 'workspace:soma', id: 'surface', label: 'SOMA hand mesh', available: false, setup: true, needsSetup: true, setupNeeded: null, reason: 'Install its prerequisites', declaration: { version: 2, settingsVersion: 1, capabilities: [], settings: [] } };
        window.snapshot = { revision: 'a'.repeat(64), registryRevision: 'registry', plugins: [soma], choice: { version: 1, selected: { owner: soma.owner, id: soma.id }, settings: {}, enabled: true }, running: false, delivery: null };
        const store = initial => { let value = initial; return { load: async () => structuredClone(value), save: async body => { value = { ...value, choice: { ...value.choice, selected: body.selected ?? null } }; return structuredClone(value); }, retry: async () => ({ delivery: null }) }; };
        const mesh = store(snapshot), correction = store({ revision: 'b'.repeat(64), registryRevision: 'registry', plugins: [], choice: { version: 1, selected: null, settings: {}, enabled: true }, running: false, delivery: null });
        window.layers = mountHandLayers(document.querySelector('#layers'), {
          onNeedsSetup: needs => { for (const tab of [document.querySelector('#text-layers'), document.querySelector('#icon-layers')]) setTabDot(tab, needs ? 'warning' : null, 'Needs setup'); },
          mesh: { pollMs: 0, ...mesh }, correction: { pollMs: 0, ...correction },
        });
      })()`);
      // The dot's box and colour, the box of what it marks, and the colours it should take.
      const dot = (id: string, part: string) => browser.evaluate(`(() => {
        const tab = document.querySelector('#${id}'), marked = tab.querySelector('${part}'), style = getComputedStyle(marked, '::after'), box = marked.getBoundingClientRect();
        const probe = document.createElement('span'); document.body.append(probe);
        const colour = name => { probe.style.color = 'var(' + name + ')'; return getComputedStyle(probe).color; };
        const result = { on: tab.dataset.dot ?? null, shown: style.content !== 'none' && style.display !== 'none', width: style.width, height: style.height, background: style.backgroundColor,
          warn: colour('--warn'), muted: colour('--muted'), top: parseFloat(style.top), right: parseFloat(style.right), markedWidth: box.width, markedHeight: box.height,
          description: tab.getAttribute('aria-description'), selected: tab.getAttribute('aria-selected'), chip: [...document.querySelectorAll('[data-mesh-ready]')].filter(e => !e.hidden).map(e => e.textContent) };
        probe.remove(); return result;
      })()`);
      const until = async (check: () => Promise<boolean>, what: string) => { for (let i = 0; i < 60; i++) { if (await check()) return; await sleep(100); } assert.fail(what); };
      await until(async () => (await dot('text-layers', '.xrb-tab-label')).on === 'warning', 'a layer waiting for its prerequisites puts the dot on the Layers tab');
      for (const [id, part] of [['text-layers', '.xrb-tab-label'], ['icon-layers', '.xrb-tab-icon']]) {
        const d = await dot(id, part) as Record<string, any>;
        assert.deepEqual(d.chip, ['Prerequisite'], 'the chip it follows shows');
        assert.equal(d.selected, 'false', `${id}: the dot shows while another tab is selected`);
        assert.equal(d.shown, true, `${id}: the dot is drawn`);
        assert.deepEqual([d.width, d.height], ['6px', '6px'], `${id}: the presets icon's dot size`);
        assert.equal(d.background, d.warn, `${id}: amber, the Prerequisite chip's colour`);
        assert.ok(d.top < 0 && d.right < 0 && d.markedWidth > 0 && d.markedHeight > 0, `${id}: at the top-right of the visible ${part}`);
        assert.equal(d.description, 'Needs setup', `${id}: announced with the tab`);
      }
      // The text tab got its label span; the icon tab's hidden label draws nothing outside its clip.
      assert.equal(await browser.evaluate(`document.querySelector('#text-layers').textContent`), 'Layers');
      assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector('#icon-layers .xrb-tab-label')).position`), 'absolute', 'the icon row keeps its label visually hidden');
      // Installed: the chip says Ready, and the dot goes with it.
      await browser.evaluate(`layers.mesh.refresh({ ...snapshot, plugins: [{ ...snapshot.plugins[0], available: true, needsSetup: false, reason: 'Available' }] }, { discard: true })`);
      await until(async () => (await dot('icon-layers', '.xrb-tab-icon')).on === null, 'after install the dot is gone');
      assert.equal((await dot('text-layers', '.xrb-tab-label')).on, null);
      assert.equal((await dot('text-layers', '.xrb-tab-label')).description, null, 'no stale description');
      // Back to needing setup, then the layer removed: the chip and the dot go together.
      await browser.evaluate(`layers.mesh.refresh(snapshot, { discard: true })`);
      await until(async () => (await dot('text-layers', '.xrb-tab-label')).on === 'warning', 'the dot returns with the chip');
      await browser.evaluate(`document.querySelector('[data-mesh-layer-remove]').click()`);
      await until(async () => (await dot('text-layers', '.xrb-tab-label')).on === null, 'removing the layer clears the dot');
      // The shared helper's neutral tone is the presets icon's muted dot.
      await browser.evaluate(`setTabDot(document.querySelector('#text-layers'), 'neutral', '')`);
      const neutral = await dot('text-layers', '.xrb-tab-label') as Record<string, any>;
      assert.equal(neutral.background, neutral.muted); assert.equal(neutral.description, null);
      await browser.evaluate('layers.dispose()');
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
