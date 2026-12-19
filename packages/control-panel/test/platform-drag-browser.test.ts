import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { packager as desktopPackager } from '@xr-build/desktop-package/testing';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const fakePackager = (name: string, target?: string) => ({ dir: '', packager: { name, label: name === 'headset' ? 'Headset' : 'Station', target,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds in UI fixture'); } } as any });
const toBuild = (order: string[]) => order.map(id => ({ 'webxr:': 'host:station' })[id] ?? id);

test('native paired-slot drops are instant, shared, persistent and rollback together', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: desktopPackager }, fakePackager('headset', 'webxr'), fakePackager('station')], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const layout = (await f.request('GET', '/api/projects')).json.layout;
  assert.equal((await f.request('PATCH', '/api/layout/platform-slots', { revision: layout.revision, platformSlots: ['desktop', 'headset', 'alt'] })).status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const read=fetch;window.fetch=async(...args)=>{const response=await read(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};})()` });
    const order = `Array.from(document.querySelectorAll('#settings .platform-options button'),b=>b.dataset.choice)`;
    const until = async (expression: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression+' '+JSON.stringify(await evaluate(`({writes:window.__layoutWrites,done:window.__layoutDone,snapshot:window.__dropSnapshot,events:window.__dragEvents,order:${order},surface:document.querySelector('.project-workflow-tabs [aria-selected="true"]')?.dataset.surface,toasts:[...document.querySelectorAll('.xrb-toast')].map(e=>e.textContent)})`))); };
    const ready = async () => {
      await until(`document.querySelector('#component-settings [name="display"]') && !document.querySelector('#component-settings .runtime-settings').textContent.includes('Refreshing') && document.querySelectorAll('.platform-options button').length===3`);
      await evaluate(`window.__displayBefore=document.querySelector('#component-settings [name="display"]');window.__dragEvents=[];document.addEventListener('dragstart',e=>window.__dragEvents.push({type:e.type,trusted:e.isTrusted}),true);document.addEventListener('dragend',e=>window.__dragEvents.push({type:e.type,trusted:e.isTrusted}),true);window.__layoutWrites=0;window.__layoutDone=0;window.__holdLayout=true;window.__failAt=0;window.__releaseLayout=null;const read=window.fetch;window.fetch=async(...args)=>{if(String(args[0]).endsWith('/api/layout/platform-slots')&&args[1]?.method==='PATCH'){window.__layoutWrites++;if(window.__holdLayout)await new Promise(resolve=>window.__releaseLayout=resolve);if(window.__failAt===window.__layoutWrites){window.__layoutDone++;return new Response(JSON.stringify({error:'fixture layout refused'}),{status:500,headers:{'content-type':'application/json'}});}const response=await read(...args);window.__layoutDone++;return response;}return read(...args);};`);
    };
    const evidence = async (name: string) => {
      if (process.env.XRB_TEST_ROOT) await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    };
    const switchSurface = async (surface: string) => {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected')==='true'`);
    };
    let dragCount = 0;
    const nativeDrag = async (to: 'first' | 'last' | 'self' | 'cancel', choice: string | null = null) => {
      const prefix = `platform-drag-${++dragCount}`;
      await evaluate(`window.__dragEvents=[];window.__dropSnapshot=null;window.__displayBefore=document.querySelector('#component-settings [name="display"]');true`);
      const point = await evaluate(`(()=>{const a=[...document.querySelectorAll('.platform-options button')],from=${choice ? `a.find(b=>b.dataset.choice===${JSON.stringify(choice)})` : 'a[0]'},r=from.getBoundingClientRect(),first=a[0].getBoundingClientRect(),last=a.at(-1).getBoundingClientRect();from.focus();return {x:r.left+r.width/2,y:r.top+r.height/2,dropX:${to === 'first' ? 'first.left-80' : to === 'last' ? 'last.right+100' : 'r.left+r.width/2'},dropY:last.bottom+65,choice:from.dataset.choice};})()`);
      await send('Input.setInterceptDrags', { enabled: to !== 'cancel' });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x: point.x, y: point.y });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: point.x + 18, y: point.y });
      await until(`window.__dragEvents.some(e=>e.type==='dragstart'&&e.trusted)`);
      if (to === 'cancel') {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, x: point.x, y: point.y });
        await send('Input.setInterceptDrags', { enabled: false }); return null;
      }
      await evaluate(`document.addEventListener('drop',()=>window.__dropSnapshot={order:${order},dragging:!!document.querySelector('.platform-options .dragging'),sameField:window.__displayBefore===document.querySelector('#component-settings [name="display"]'),refreshing:document.querySelector('#component-settings .runtime-settings')?.textContent.includes('Refreshing')??false,selected:document.querySelector('.platform-options [aria-pressed="true"]').dataset.choice,focused:document.activeElement?.dataset.choice,completed:window.__layoutDone},{capture:true,once:true})`);
      const data = { items: [{ mimeType: 'text/plain', data: point.choice }], dragOperationsMask: 16 };
      await send('Input.dispatchDragEvent', { type: 'dragEnter', x: point.dropX, y: point.dropY, data });
      await send('Input.dispatchDragEvent', { type: 'dragOver', x: point.dropX, y: point.dropY, data });
      await evidence(prefix + '-before');
      await send('Input.dispatchDragEvent', { type: 'drop', x: point.dropX, y: point.dropY, data });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, x: point.dropX, y: point.dropY });
      await send('Input.setInterceptDrags', { enabled: false }); await evidence(prefix + '-after');
      return evaluate(`window.__dropSnapshot`);
    };
    const release = async (count: number) => {
      await until(`typeof window.__releaseLayout==='function'`);
      await evaluate(`window.__holdLayout=false;window.__releaseLayout()`); await until(`window.__layoutDone===${count}`);
    };
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`); await ready();
    assert.deepEqual(await evaluate(order), ['host:', 'webxr:headset', 'webxr:']);
    const dropped = await nativeDrag('first', 'webxr:headset'), runFirst = ['webxr:headset', 'host:', 'webxr:'];
    assert.deepEqual(dropped.order, runFirst, 'same-event movement before the held reply');
    assert.equal(dropped.completed, 0); assert.equal(dropped.dragging, false); assert.equal(dropped.sameField, true); assert.equal(dropped.refreshing, false);
    assert.equal(dropped.selected, 'host:'); assert.equal(dropped.focused, 'webxr:headset');
    assert.deepEqual((await f.request('GET', '/api/layout/platform-slots')).json.platformSlots, ['desktop', 'headset', 'alt']);
    await release(1);
    await until(`fetch('/api/layout/platform-slots').then(r=>r.json()).then(c=>JSON.stringify(c.platformSlots)==='["headset","desktop","alt"]')`);
    assert.equal(await evaluate(`window.__displayBefore===document.querySelector('#component-settings [name="display"]')`), true);
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`); await ready();
    assert.deepEqual(await evaluate(order), runFirst, 'slots survive reload');
    await switchSurface('build'); assert.deepEqual(await evaluate(order), toBuild(runFirst));
    const buildFirst = (await nativeDrag('first', 'host:station')).order;
    assert.deepEqual(buildFirst, ['host:station', 'webxr:headset', 'host:']);
    await switchSurface('display'); assert.deepEqual(await evaluate(order), ['webxr:', 'webxr:headset', 'host:'], 'other surface uses the optimistic slots before acknowledgement');
    await release(1);
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`); await ready();
    assert.deepEqual(await evaluate(order), ['webxr:', 'webxr:headset', 'host:']);
    // Two quick drags on different surfaces share a queue and one optimistic order.
    const runNext = (await nativeDrag('last')).order;
    await switchSurface('build'); assert.deepEqual(await evaluate(order), toBuild(runNext));
    const buildNext = (await nativeDrag('first', 'host:')).order;
    assert.equal(await evaluate(`window.__layoutWrites`), 1); await release(2);
    assert.deepEqual(await evaluate(order), buildNext);
    await switchSurface('display');
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`); await ready();
    const runSaved = await evaluate(order); assert.deepEqual(toBuild(runSaved), buildNext);
    await switchSurface('build'); assert.deepEqual(await evaluate(order), buildNext);
    // The first save succeeds; the newer cross-surface save fails and both roll back to that confirmed order.
    await switchSurface('display'); await evaluate(`window.__failAt=2`);
    const confirmedRun = (await nativeDrag('last')).order;
    await switchSurface('build'); assert.deepEqual(await evaluate(order), toBuild(confirmedRun));
    const rejected = (await nativeDrag('last')).order; assert.notDeepEqual(rejected, toBuild(confirmedRun));
    await release(2); await until(`document.body.textContent.includes('fixture layout refused')`);
    await until(`JSON.stringify(${order})===${JSON.stringify(JSON.stringify(toBuild(confirmedRun)))}`);
    await switchSurface('display'); assert.deepEqual(await evaluate(order), confirmedRun, 'both surfaces roll back to one confirmed slot order');
    await evaluate(`window.__failAt=0`);
    const writes = await evaluate(`window.__layoutWrites`); await nativeDrag('self');
    assert.equal(await evaluate(`window.__layoutWrites`), writes);
    await nativeDrag('cancel'); await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    assert.equal(await evaluate(`!!document.querySelector('.platform-options .dragging,.platform-options .drop-before,.platform-options .drop-after')`), false);
    assert.equal(await evaluate(`window.__layoutWrites`), writes);
  });
});
