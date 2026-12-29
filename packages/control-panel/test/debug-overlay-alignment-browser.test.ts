import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Source: the reported Bottom · Center overlay with a full first row and Machine stranded at the left of the second row.
test('overlay Position aligns a lone card without changing full rows or block widths', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const runtime = import.meta.resolve('@app/runtime/core');
  const widgetDir = path.join(REPO, 'embedded/plugins/debug/browser');
  const modules = new Map<string, string>(await Promise.all([
    ...['debug-overlay-dom.ts', 'debug-overlay.ts'].map(async name => [`/${name}`, stripTypeScriptTypes(await readFile(new URL(name, runtime), 'utf8'))] as const),
    ...['cards.mjs', 'client.mjs', 'topic-sources.mjs'].map(async name => [`/debug/${name}`, await readFile(path.join(widgetDir, name), 'utf8')] as const),
    ['/debug/dom-controls.mjs', await readFile(new URL('../ui/design-system/enhancers/dom-controls.js', import.meta.url), 'utf8')] as const,
    ['/charts/index.js', await readFile(new URL(import.meta.resolve('@xr-build/charts')), 'utf8')] as const,
  ]));
  const server = createServer((request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Debug overlay</title>');
    const source = modules.get(request.url ?? '');
    if (source !== undefined) return response.writeHead(200, { 'content-type': 'text/javascript' }).end(source);
    response.writeHead(404).end();
  });
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const viewport = (width: number) => send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await viewport(1440);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await navigate(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, '!!document.body');
    await evaluate(`void (window.openOverlay = async (cards) => {
      const { mountOverlay } = await import('/debug-overlay-dom.ts');
      window.overlay?.dispose();
      window.overlay = await mountOverlay({ shortcut: 'Ctrl+KeyD', module: '/debug/cards.mjs', charts: '/charts/index.js',
        preset: {name: 'Default', cards, overlay: { position: 'bottom', align: 'center', toolbar: 'bottom', size: 'medium', opacity: .7 }} }, '', false);
    });`);
    const shadow = `document.querySelector('.app-debug-overlay-host').shadowRoot`;
    type Card = { topic: string; left: number; top: number; width: number };
    const geometry = (): Promise<Card[]> => evaluate(`Array.from(${shadow}.querySelectorAll('.app-debug-card'), card => {
      const { left, top, width } = card.getBoundingClientRect(); return { topic: card.dataset.topic, left, top, width };
    })`);
    const click = async (selector: string) => {
      const point = await evaluate(`(() => {const r = ${shadow}.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    const choose = async (align: string) => {
      await click('[aria-label="Overlay position"]');
      await click(`[role=listbox][aria-label="Position"] [data-value="horizontal:${align}"]`);
    };
    const preset = ['core.system', 'core.frame', 'core.renderer', 'core.session', 'core.machine'];
    await evaluate(`openOverlay(${JSON.stringify(preset)})`);
    const baseline = await geometry();
    assert.deepEqual(baseline.map(card => card.topic), preset);
    assert.ok(baseline.slice(0, 4).every(card => card.top === baseline[0].top) && baseline[4].top > baseline[0].top, 'Machine is alone under a full row');
    // Four 350px blocks, three 8px gaps and 8px edge padding fit the 1440px viewport.
    for (const [align, left] of [['left', 8], ['center', 545], ['right', 1082]] as const) {
      await choose(align);
      const cards = await geometry();
      assert.deepEqual(cards.slice(0, 4), baseline.slice(0, 4), `${align}: full row stays put`);
      assert.deepEqual(cards[4], { topic: 'core.machine', left, top: baseline[4].top, width: 350 }, `${align}: Machine moves without changing size or row`);
    }

    const wide = { id: 'system', topic: 'core.system', width: 'fill' };
    await evaluate(`openOverlay(${JSON.stringify(['core.frame', wide, 'core.renderer', 'core.machine'])})`);
    const [frame, system, renderer, machine] = await geometry();
    assert.equal(system.width, 708, 'System occupies two blocks and the gap');
    assert.equal(renderer.top, frame.top, 'the two-block card and its neighbors fit one row');
    assert.equal(machine.left, 545, 'the next row stays centered after a mixed-width row');

    await viewport(540);
    await evaluate(`openOverlay(${JSON.stringify([wide, 'core.machine'])})`);
    const [narrowSystem, narrowMachine] = await geometry();
    assert.deepEqual([narrowSystem.left, narrowSystem.width, narrowMachine.left, narrowMachine.width], [8, 524, 8, 524], 'a narrow eye keeps both cards to one fitting block');
    assert.ok(narrowMachine.top > narrowSystem.top, 'the narrow eye shows the cards in order');
    await evaluate('window.overlay.dispose()');
  });
});
