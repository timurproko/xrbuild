import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('text tabs hover with a brighter label only and segmented choices hover like a dropdown', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'tabs-hover-'));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await navigate(server.url, `document.querySelectorAll('.nav-tabs .xrb-tab').length >= 2 && !!document.querySelector('button.xrb-icon-button')`);
      const hover = async (target: string) => {
        const point = await evaluate(`(() => { const r = (${target}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await sleep(250);
      };
      const tab = (selected: boolean) => `[...document.querySelectorAll('.nav-tabs .xrb-tab')].find(t => (t.getAttribute('aria-selected') === 'true') === ${selected})`;
      const look = (target: string) => evaluate(`(() => { const t = ${target}, s = getComputedStyle(t); return { color: s.color, own: s.backgroundColor, fill: getComputedStyle(t, '::before').content }; })()`);
      const bright = await evaluate(`getComputedStyle(${tab(true)}).color`);
      const rest: any = await look(tab(false));
      assert.notEqual(rest.color, bright, 'an unselected tab is muted at rest');
      await hover(tab(false));
      assert.deepEqual(await look(tab(false)), { color: bright, own: 'rgba(0, 0, 0, 0)', fill: 'none' }, 'hover only brightens the label: no fill behind it');
      // A segmented choice hovers like a dropdown; the pressed choice keeps its accent look.
      await evaluate(`(() => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:40px;top:40px;z-index:1000;display:flex;gap:40px';
        box.innerHTML = '<div class="xrb-segmented"><button type="button" id="seg-off" aria-pressed="false">Off</button><button type="button" id="seg-on" aria-pressed="true">On</button></div><button type="button" class="dropdown-btn" id="seg-ref">Ref</button>';
        document.body.append(box); })()`);
      const edge = (id: string) => evaluate(`(() => { const s = getComputedStyle(document.querySelector('#${id}')); return [s.backgroundColor, s.borderTopColor]; })()`);
      const hovered = async (id: string) => { await hover(`document.querySelector('#${id}')`); return edge(id); };
      const pressed = await edge('seg-on');
      assert.deepEqual(await hovered('seg-off'), await hovered('seg-ref'), 'an unselected segmented choice hovers like a dropdown');
      assert.deepEqual(await hovered('seg-on'), pressed, 'the pressed choice does not change on hover');
    });
  } finally {
    await new Promise<void>(r => server.server.close(() => r())); server.server.closeAllConnections?.();
    await fs.rm(workspace, { recursive: true, force: true });
  }
});
