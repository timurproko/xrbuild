// Intent: the test window has a corner handle, like the debug overlay's card handle, that scales the whole window in proportion
// from its top-left corner; today's size is the smallest, the largest fits the browser window and comes down when the window
// shrinks, the grip at the top still moves it, and the chosen size is remembered across reloads for every test.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('The test window scales from its bottom-right handle, no smaller than today, to what fits, and keeps its size', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-test-resize' });
  const server = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort(), debugTestRunner: async (_run, io) => {
    io.part('open'); await io.answer('Is the newly opened app visible and drawing?', ['Yes', 'No'], io.signal);
    await new Promise<void>((_, reject) => io.signal.addEventListener('abort', () => reject(new Error('Stopped')), { once: true }));
    return [];
  } });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  const post = (route: string, body: object) => fetch(server.url + 'api/debug/tests/' + route, { method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  // The test copy of the app is made under Prerequisites before Play.
  const base = { check: 'launch', part: 'open', platform: 'browser', app: 'bundled:ui-kit' };
  assert.equal((await post('install', { ...base, step: 'app-copy', acceptTerms: false })).status, 202);
  for (const end = Date.now() + 30000; Date.now() < end;) { const rows = (await (await post('prerequisites', base)).json() as { items: { state: string }[] }).items; if (rows.every(row => row.state === 'ready')) break; await new Promise(r => setTimeout(r, 100)); }
  const started = await post('start', { check: 'launch', part: 'open', platform: 'browser', app: 'bundled:ui-kit' });
  assert.equal(started.status, 202);
  const { id } = await started.json() as CheckRun;
  const wait = async (evaluate: (value: string) => Promise<unknown>, condition: string) => { for (const end = Date.now() + 20000; Date.now() < end;) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(condition); };
  const dialog = `document.querySelector('dialog[aria-labelledby="test-run-title"]')`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const read = async () => JSON.parse(String(await evaluate(`JSON.stringify((()=>{const d=${dialog},b=d.getBoundingClientRect(),h=document.getElementById('test-run-title').getBoundingClientRect(),g=d.querySelector('.ds-dialog-resize').getBoundingClientRect();
      return {scale:Number(d.dataset.scale),left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,title:h.height,grip:[g.width,g.height],gx:g.left+g.width/2,gy:g.top+g.height/2,vw:innerWidth,vh:innerHeight,kept:localStorage.getItem('panel.test-window-scale')};})())`))) as
      { scale: number; left: number; top: number; right: number; bottom: number; width: number; title: number; grip: number[]; gx: number; gy: number; vw: number; vh: number; kept: string | null };
    const drag = async (toX: number, toY: number) => {
      const from = await read();
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.gx, y: from.gy });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.gx, y: from.gy, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (from.gx + toX) / 2, y: (from.gy + toY) / 2, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: toX, y: toY, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: toX, y: toY, button: 'left', clickCount: 1 });
      await sleep(150);
      return read();
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, mobile: false, deviceScaleFactor: 1 });
    await navigate(server.url + 'debug/#test', `!!${dialog}`);
    await wait(evaluate, `!!${dialog}.querySelector('.ds-dialog-resize') && !!${dialog}.dataset.scale`);
    const start = await read();
    assert.equal(start.scale, 1, 'it opens at today\'s size');
    assert.ok(start.grip[0] >= 24 && start.grip[1] >= 24, `a grab area a headset ray can hold: ${start.grip}`);
    assert.ok(start.right <= start.vw && start.bottom <= start.vh);
    // Smaller than today is refused.
    const smaller = await drag(start.gx - 80, start.gy - 60);
    assert.equal(smaller.scale, 1, 'today\'s size is the smallest');
    // Bigger scales everything in proportion, from the same top-left corner.
    const bigger = await drag(smaller.gx + 150, smaller.gy + 120);
    assert.ok(bigger.scale > 1.1, `it grew: ${bigger.scale}`);
    assert.ok(Math.abs(bigger.left - start.left) <= 1 && Math.abs(bigger.top - start.top) <= 1, 'the top-left corner stays');
    assert.ok(Math.abs(bigger.width / start.width - bigger.scale) < 0.02 && Math.abs(bigger.title / start.title - bigger.scale) < 0.05, 'width and text scale together');
    // The largest fits the browser window.
    const largest = await drag(5000, 5000);
    assert.ok(largest.scale > bigger.scale && largest.right <= largest.vw && largest.bottom <= largest.vh, `it fits: ${JSON.stringify(largest)}`);
    // The size is remembered across a reload.
    assert.equal(Number(largest.kept).toFixed(2), largest.scale.toFixed(2));
    await evaluate('setTimeout(() => location.reload(), 0)');
    await sleep(500);
    await wait(evaluate, `!!document.querySelector('dialog[aria-labelledby="test-run-title"]')?.dataset.scale`);
    assert.ok(Math.abs((await read()).scale - largest.scale) < 0.02, 'the size comes back after a reload');
    // A smaller browser window brings the size down to fit, and the wish returns with the room.
    await send('Emulation.setDeviceMetricsOverride', { width: 700, height: 800, mobile: false, deviceScaleFactor: 1 });
    await wait(evaluate, `${dialog}.getBoundingClientRect().right<=innerWidth`);
    const fit = await read();
    assert.ok(fit.scale < largest.scale && fit.right <= fit.vw && fit.bottom <= fit.vh, `it fits the smaller window: ${JSON.stringify(fit)}`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, mobile: false, deviceScaleFactor: 1 });
    await wait(evaluate, `Math.abs(Number(${dialog}.dataset.scale)-${largest.scale})<0.02`);
    // The top grip still moves the window.
    await drag(start.left + start.width * 1.5, start.top + 600);
    const before = await read();
    assert.ok(before.scale > 1 && before.scale < largest.scale);
    const grip = JSON.parse(String(await evaluate(`JSON.stringify((()=>{const r=${dialog}.querySelector('.ds-drag-handle').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})())`))) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: grip.x, y: grip.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: grip.x - 40, y: grip.y + 10, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: grip.x - 40, y: grip.y + 10, button: 'left', clickCount: 1 });
    await sleep(150);
    const moved = await read();
    assert.ok(moved.top > before.top + 5 && moved.scale === before.scale, `the grip moves the window without changing its size: ${JSON.stringify([before, moved, grip])}`);
    assert.equal((await post('stop', { run: id })).status, 200);
    await wait(evaluate, `fetch('/api/debug/tests').then(r=>r.json()).then(s=>s.history.some(run=>run.id==='${id}'))`);
  });
});
