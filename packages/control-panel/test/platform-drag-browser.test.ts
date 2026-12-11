import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const fakePackager = (name: string, target?: string) => ({ dir: '', packager: { name, label: name === 'headset' ? 'Headset' : 'Station', target,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds in UI fixture'); } } as any });

test('native platform drops land immediately in empty space, persist without replacing fields, and roll back failed saves', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [fakePackager('headset', 'webxr'), fakePackager('station')], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const read=fetch;window.fetch=async(...args)=>{const response=await read(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};})()` });
    const until = async (expression: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression+' '+JSON.stringify(await evaluate(`({writes:window.__layoutWrites,done:window.__layoutDone,snapshot:window.__dropSnapshot,events:window.__dragEvents,order:[...document.querySelectorAll('.platform-options button')].map(b=>b.dataset.choice),surface:document.querySelector('.project-workflow-tabs [aria-selected="true"]')?.dataset.surface,toasts:[...document.querySelectorAll('.xrb-toast')].map(e=>e.textContent)})`))); };
    const order = `Array.from(document.querySelectorAll('#settings .platform-options button'),b=>b.dataset.choice)`;
    const ready = async () => {
      await until(`document.querySelector('#settings [name="display"]') && !document.querySelector('#settings .runtime-settings').textContent.includes('Refreshing') && document.querySelectorAll('.platform-options button').length===3`);
      await evaluate(`window.__displayBefore=document.querySelector('#settings [name="display"]');window.__dragEvents=[];document.addEventListener('dragstart',e=>window.__dragEvents.push({type:e.type,trusted:e.isTrusted}),true);document.addEventListener('dragend',e=>window.__dragEvents.push({type:e.type,trusted:e.isTrusted}),true);window.__layoutWrites=0;window.__layoutDone=0;window.__holdLayout=true;window.__failSurface=null;const read=window.fetch;window.fetch=async(...args)=>{if(String(args[0]).endsWith('/api/layout/platform-orders')&&args[1]?.method==='PATCH'){window.__layoutWrites++;if(window.__holdLayout)await new Promise(resolve=>window.__releaseLayout=resolve);if(window.__failSurface===JSON.parse(args[1].body).surface){window.__layoutDone++;return new Response(JSON.stringify({error:'fixture layout refused'}),{status:500,headers:{'content-type':'application/json'}});}const response=await read(...args);window.__layoutDone++;return response;}return read(...args);};`);
    };
    const evidence = async (name: string) => {
      if (process.env.XRB_TEST_ROOT) await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    };
    let dragCount = 0;
    const nativeDrag = async (to: 'first' | 'last' | 'self' | 'cancel', snapshot = true) => {
      const evidencePrefix = `platform-drag-${++dragCount}`;
      await evaluate(`window.__dragEvents=[];window.__dropSnapshot=null;window.__displayBefore=document.querySelector('#settings [name="display"]')`);
      const point = await evaluate(`(()=>{const a=[...document.querySelectorAll('.platform-options button')],r=a[0].getBoundingClientRect(),last=a.at(-1).getBoundingClientRect();a[0].focus();return {x:r.left+r.width/2,y:r.top+r.height/2,dropX:${to === 'first' ? 'r.left-80' : to === 'last' ? 'last.right+100' : 'r.left+r.width/2'},dropY:last.bottom+65,choice:a[0].dataset.choice};})()`);
      await send('Input.setInterceptDrags', { enabled: to !== 'cancel' });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x: point.x, y: point.y });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: point.x + 18, y: point.y });
      await until(`window.__dragEvents.some(e=>e.type==='dragstart'&&e.trusted)`);
      if (to === 'cancel') {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, x: point.x, y: point.y });
        await send('Input.setInterceptDrags', { enabled: false });
        return null;
      }
      if (snapshot) await evaluate(`document.addEventListener('drop',()=>window.__dropSnapshot={order:${order},dragging:!!document.querySelector('.platform-options .dragging'),sameField:window.__displayBefore===document.querySelector('#settings [name="display"]'),refreshing:document.querySelector('#settings .runtime-settings')?.textContent.includes('Refreshing')??false,selected:document.querySelector('.platform-options [aria-pressed="true"]').dataset.choice,focused:document.activeElement?.dataset.choice,completed:window.__layoutDone},{capture:true,once:true})`);
      const data = { items: [{ mimeType: 'text/plain', data: point.choice }], dragOperationsMask: 16 };
      await send('Input.dispatchDragEvent', { type: 'dragEnter', x: point.dropX, y: point.dropY, data });
      await send('Input.dispatchDragEvent', { type: 'dragOver', x: point.dropX, y: point.dropY, data });
      await evidence(evidencePrefix + '-before');
      await send('Input.dispatchDragEvent', { type: 'drop', x: point.dropX, y: point.dropY, data });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, x: point.dropX, y: point.dropY });
      await send('Input.setInterceptDrags', { enabled: false });
      await evidence(evidencePrefix + '-after');
      return evaluate(`window.__dropSnapshot`);
    };
    await navigate(f.server.url, `!!document.querySelector('#settings [name="display"]')`);
    await ready();
    const initial = await evaluate(order), changed = [...initial.slice(1), initial[0]];
    const dropped = await nativeDrag('last');
    assert.ok(dropped, 'trusted native move drop dispatches the DOM drop event');
    assert.deepEqual(dropped.order, changed, 'order changes synchronously inside drop, before any save reply');
    assert.equal(dropped.completed, 0); assert.equal(dropped.dragging, false); assert.equal(dropped.sameField, true); assert.equal(dropped.refreshing, false);
    assert.equal(dropped.selected, initial[0]); assert.equal(dropped.focused, initial[0]);
    await until(`typeof window.__releaseLayout==='function'`);
    assert.deepEqual((await f.request('GET', '/api/layout/platform-orders')).json.platformOrders, {});
    await evaluate(`window.__holdLayout=false;window.__releaseLayout()`); await until(`window.__layoutDone===1`);
    await until(`fetch('/api/layout/platform-orders').then(r=>r.json()).then(c=>JSON.stringify(c.platformOrders.run)===${JSON.stringify(JSON.stringify(changed))})`);
    assert.equal(await evaluate(`window.__displayBefore===document.querySelector('#settings [name="display"]')`), true, 'the successful save/SSE do not replace Display');
    assert.equal(await evaluate(`!!document.querySelector('.platform-options .dragging,.platform-options .drop-before,.platform-options .drop-after')`), false);
    await navigate(f.server.url, `!!document.querySelector('#settings [name="display"]')`); await ready();
    assert.deepEqual(await evaluate(order), changed, 'saved order survives reload');
    const switchSurface = async (surface: string) => {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected')==='true'`);
    };
    await switchSurface('build');
    const buildInitial = await evaluate(order);
    assert.deepEqual(buildInitial, ['host:', 'host:station', 'webxr:headset'], 'Run drag never changes Build order');
    await switchSurface('display'); assert.deepEqual(await evaluate(order), changed);
    // Two drags on different surfaces while the first save remains held.
    const runNext = (await nativeDrag('last')).order;
    await until(`typeof window.__releaseLayout==='function'`);
    await switchSurface('build'); assert.deepEqual(await evaluate(order), buildInitial);
    const buildNext = (await nativeDrag('last')).order;
    assert.equal(await evaluate(`window.__layoutWrites`), 1, 'cross-surface writes serialize behind the held revision');
    await evaluate(`window.__holdLayout=false;window.__releaseLayout()`); await until(`window.__layoutDone===2`);
    await until(`fetch('/api/layout/platform-orders').then(r=>r.json()).then(c=>JSON.stringify(c.platformOrders)===${JSON.stringify(JSON.stringify({ run: runNext, build: buildNext }))})`);
    assert.deepEqual(await evaluate(order), buildNext);
    await switchSurface('display'); assert.deepEqual(await evaluate(order), runNext);
    await navigate(f.server.url, `!!document.querySelector('#settings [name="display"]')`); await ready();
    assert.deepEqual(await evaluate(order), runNext);
    await switchSurface('build'); assert.deepEqual(await evaluate(order), buildNext, 'both surface orders survive reload');
    await switchSurface('display'); await evaluate(`window.__failSurface='run'`);
    const failed = await nativeDrag('last'); assert.notDeepEqual(failed.order, runNext, 'failed save moves optimistically');
    await until(`typeof window.__releaseLayout==='function'`);
    await switchSurface('build'); const buildFinal = (await nativeDrag('last')).order;
    await evaluate(`window.__holdLayout=false;window.__releaseLayout()`); await until(`window.__layoutDone===2`);
    await until(`document.body.textContent.includes('fixture layout refused')`);
    assert.deepEqual(await evaluate(order), buildFinal, 'failed Run save does not roll back the pending Build drag');
    await switchSurface('display'); assert.deepEqual(await evaluate(order), runNext, 'only failed surface rolls back');
    const stored = (await f.request('GET', '/api/layout/platform-orders')).json;
    assert.deepEqual(stored.platformOrders, { run: runNext, build: buildFinal });
    await evaluate(`window.__failSurface=null;window.__dragEvents=[]`);
    const writes = await evaluate(`window.__layoutWrites`); await nativeDrag('self');
    assert.equal(await evaluate(`window.__layoutWrites`), writes, 'dropping in the current slot saves nothing');
    assert.equal(await evaluate(`!!document.querySelector('.platform-options .dragging')`), false);
    await nativeDrag('cancel');
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    assert.equal(await evaluate(`!!document.querySelector('.platform-options .dragging,.platform-options .drop-before,.platform-options .drop-after')`), false, 'Escape always clears native drag state: ' + JSON.stringify(await evaluate(`window.__dragEvents`)));
    assert.equal(await evaluate(`window.__layoutWrites`), writes, 'cancelled drags save nothing');
  });
});
