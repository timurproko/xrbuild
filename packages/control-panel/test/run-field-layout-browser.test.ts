import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const headsetPackager = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds in UI fixture'); } };

test('Run and modal keep half columns and a following switches line; busy ends at write acknowledgement', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: headsetPackager as any, run: HEADSET_DECLARATION }], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (condition: string) => { for (let i=0;i<160;i++) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(condition); };
    await navigate(f.server.url, `!!document.querySelector('#settings [name="display"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.querySelector('button.proj.selected')?.dataset.id==='launcher'&&!!document.querySelector('#settings [name="display"]')&&!document.querySelector('.runtime-settings').textContent.includes('Refreshing')&&${runSettingsRead('launcher')}`);
    await sleep(100);
    const desktop = await evaluate(`document.querySelector('#settings [name="display"]').closest('.dropdown').getBoundingClientRect().width`);
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await until(`!!document.querySelector('.run-adjust-dialog [name="display"]')`);
    const modalDesktop = await evaluate(`document.querySelector('.run-adjust-dialog [name="display"]').closest('.dropdown').getBoundingClientRect().width`);
    await evaluate(`document.querySelector('.run-adjust-dialog .xrb-dialog-close').click();document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`!!document.querySelector('#settings [name="headsetInputs"]')`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(v=>v.platform==='headset')`); await sleep(200);
    const geometry = (modal=false) => evaluate(`(()=>{const root=document.querySelector('${modal?'.run-adjust-dialog':'#settings'}'),input=root.querySelector('[name="${modal?'headsetDialogInputs':'headsetInputs'}"]').closest('.dropdown').getBoundingClientRect(),model=root.querySelector('[name="${modal?'headsetDialogControllerModels':'headsetControllerModels'}"]')?.closest('.dropdown').getBoundingClientRect(),ray=root.querySelector('[data-headset-input="handRay"]')?.closest('.xrb-field-label').getBoundingClientRect(),grid=root.querySelector('${modal?'.run-adjust-grid':'.runtime-settings'}').getBoundingClientRect();return {width:input.width,x:input.left-grid.left,model:!!model,modelWidth:model?.width,ray:!!ray,rayX:ray?ray.left-input.left:null,rayTop:ray?.top,inputBottom:input.bottom,rayWidth:ray?.width};})()`);
    let rayTop: number | null = null;
    for (const values of [[], ['hand'], ['controller'], ['hand','controller']]) {
      await evaluate(`(()=>{const input=document.querySelector('#settings [name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(values))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      const g = await geometry(); assert.ok(Math.abs(g.width-desktop)<=1); assert.equal(g.x,0); assert.equal(g.model,values.includes('controller')); assert.equal(g.ray,values.includes('hand'));
      if (g.model) assert.ok(Math.abs(g.modelWidth-desktop)<=1);
      if (g.ray) { assert.ok(g.rayTop>g.inputBottom); assert.equal(g.rayX,0); assert.ok(g.rayWidth<120); if(rayTop!==null)assert.equal(g.rayTop,rayTop); rayTop=g.rayTop; }
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values.general?.inputs)===${JSON.stringify(JSON.stringify(values))})`);
      await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`); await until(`!!document.querySelector('.run-adjust-dialog [name="headsetDialogInputs"]')`);
      const m = await geometry(true); assert.ok(Math.abs(m.width-modalDesktop)<=1); assert.equal(m.x,0); assert.equal(m.model,g.model); assert.equal(m.ray,g.ray);
      if(m.model)assert.ok(Math.abs(m.modelWidth-modalDesktop)<=1);if(m.ray){assert.ok(m.rayTop>m.inputBottom);assert.equal(m.rayX,0);}
      await evaluate(`document.querySelector('.run-adjust-dialog .xrb-dialog-close').click()`);
    }
    const narrow = await evaluate(`(()=>{const grid=document.querySelector('.runtime-settings');grid.style.width='320px';const r=grid.getBoundingClientRect(),fields=[...grid.querySelectorAll('.dropdown')].map(e=>e.getBoundingClientRect());const result={width:fields[0].width,wrap:fields[1].top>fields[0].top,inside:fields.every(b=>b.right<=r.right+1)};grid.style.width='';return result;})()`);
    assert.deepEqual(narrow,{width:320,wrap:true,inside:true});
    // Hold the acknowledgement and all catalog reads independently. A completed write must not spin for the catalog.
    await evaluate(`(()=>{const read=window.fetch;window.__holdCatalog=true;window.__catalog=[];window.fetch=async(...args)=>{const u=new URL(String(args[0]),location.href);if(u.pathname==='/api/projects'&&(!args[1]?.method||args[1].method==='GET')&&window.__holdCatalog)await new Promise(r=>window.__catalog.push(r));const response=await read(...args);if(args[1]?.method==='PUT'&&u.pathname.endsWith('/portable-run')){window.__writePersisted=true;await new Promise(r=>window.__releaseWrite=r);}return response;};const input=document.querySelector('#settings [name="headsetInputs"]');input.value='[]';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    try {
      await until(`window.__writePersisted && document.querySelector('#settings [name="headsetInputs"]').closest('.dropdown').getAttribute('aria-busy')==='true'`);
      await evaluate(`window.__releaseWrite()`);
      await until(`document.querySelector('#settings [name="headsetInputs"]').closest('.dropdown').getAttribute('aria-busy')!=='true'`);
      assert.equal(await evaluate(`window.__holdCatalog`),true);
      await sleep(200); assert.equal(await evaluate(`document.querySelector('#settings [name="headsetInputs"]').closest('.dropdown').hasAttribute('aria-busy')`),false);
    } finally { await evaluate(`window.__holdCatalog=false;window.__releaseWrite?.();for(const release of window.__catalog)release()`); }
  });
});
