import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

test('open Input ticks immediately update fields, tabs and tags; failures restore the same effective state', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await componentSettingsFixture(t),p=await f.get();
  f.server.panel.packagers={found:[{dir:f.core,packager:{name:'headset',label:'Headset',target:'webxr',needs:{built:true},identityFields:[],validate:()=>[],build:async()=>{throw Error('No builds');}} as any}],problems:[]};
  f.server.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});
  assert.equal((await f.request('PUT','/api/projects/launcher/manifest',{manifest:{...p.manifest,target:'webxr',platform:'headset'},mtimeMs:p.manifestMtimeMs,revision:p.manifestRevision})).status,200);
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const read=fetch;window.fetch=async(...args)=>{const response=await read(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};})()`});
    const until=async(s:string)=>{for(let i=0;i<160;i++){if(await evaluate(s))return;await sleep(50);}assert.fail(s+' '+JSON.stringify(await evaluate(`({inputs:document.querySelector('[name="headsetInputs"]')?.value,tabs:[...document.querySelectorAll('.settings-section-tabs [data-tab]')].map(e=>e.dataset.tab),text:document.querySelector('#detail')?.textContent})`)));};
    await navigate(f.server.url,`!!document.querySelector('button.proj[data-id="launcher"]')`);await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);await until(`!!document.querySelector('#component-settings [name="headsetInputs"]')`);
    await evaluate(`(()=>{const read=fetch;window.__hold=true;window.__done=0;window.__fail=false;window.fetch=async(...args)=>{if(args[1]?.method==='PUT'&&String(args[0]).endsWith('/manifest')){if(window.__hold)await new Promise(r=>window.__release=r);if(window.__fail){window.__fail=false;window.__done++;return new Response(JSON.stringify({error:'input write refused'}),{status:500,headers:{'content-type':'application/json'}});}const response=await read(...args);window.__done++;return response;}return read(...args);};const card=document.querySelector('.component-settings-card');if(!card.hasAttribute('data-collapsed'))card.querySelector('[data-collapse]').click();card.querySelector('[data-tab="app"]').click();document.querySelector('[name="headsetInputs"]').closest('.dropdown').querySelector('.dropdown-btn').click();})()`);
    const snapshot=`(()=>{const input=document.querySelector('[name="headsetInputs"]'),owner=input.closest('.dropdown').getBoundingClientRect(),list=document.querySelector('.dropdown-list'),r=list?.getBoundingClientRect();return {inputs:JSON.parse(input.value),models:!!document.querySelector('[name="headsetControllerModels"]'),tabs:[...document.querySelectorAll('.settings-section-tabs [data-tab]')].map(e=>e.dataset.tab),active:document.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab,tags:document.querySelector('.run-chips')?.textContent,open:!!r,anchored:!!r&&Math.abs(r.left-owner.left)<2&&Math.abs(r.top-owner.bottom-4)<2};})()`;
    const toggle=()=>evaluate(`(()=>{[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='Controllers').click();return ${snapshot};})()`);
    let changed=await toggle();assert.deepEqual(changed.inputs,['hand']);assert.equal(changed.models,false);assert.deepEqual(changed.tabs,['run','ui kit']);assert.equal(changed.active,'run');assert.ok(!/Controllers|Realistic/.test(changed.tags));assert.equal(changed.open,true);assert.equal(changed.anchored,true);assert.equal(await evaluate(`window.__done`),0);
    await until(`typeof window.__release==='function'`);await evaluate(`window.__hold=false;window.__release()`);await until(`window.__done===1`);
    changed=await toggle();assert.deepEqual(changed.inputs,['hand','controller']);assert.equal(changed.models,true);assert.deepEqual(changed.tabs,['run','left','right','ui kit']);assert.equal(changed.active,'run','restoring a feature does not resurrect its hidden remembered tab');await until(`window.__done===2`);
    await evaluate(`window.__fail=true;window.__hold=true;window.__release=null`);changed=await toggle();assert.equal(changed.models,false);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='Hands').click()`);
    assert.deepEqual((await evaluate(snapshot)).inputs,[],'None hides both feature-owned fields immediately');
    await until(`typeof window.__release==='function'`);await evaluate(`window.__hold=false;window.__release()`);
    await until(`document.body.textContent.includes('input write refused')`);await until(`JSON.parse(document.querySelector('[name="headsetInputs"]').value).includes('controller')`);
    const reverted=await evaluate(snapshot);assert.equal(reverted.models,true);assert.deepEqual(reverted.tabs,['run','left','right','ui kit']);assert.match(reverted.tags,/Controllers.*Realistic/);assert.equal(reverted.open,true);assert.equal(reverted.anchored,true);assert.equal((await f.get()).manifest.headset?.controllers===false,false);
    // Escape retains its cancellation semantics even though successful toggles write in the background.
    await toggle();await until(`window.__done===4`);await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});await until(`window.__done===5`);await until(`JSON.parse(document.querySelector('[name="headsetInputs"]').value).includes('controller')`);
    assert.equal(await evaluate(`!!document.querySelector('.dropdown-list')`),false);
    // Two actual saved presets exercise the Build source, not a hard-coded Headset renderer check.
    const client=runSettingsClient(f.server.url),preset=async(name:string,inputs:string[])=>({id:await client.addPreset('launcher','headset',name,{general:{inputs}})});
    const yes=await preset('Controllers enabled',['hand','controller']),no=await preset('Hands only',['hand']);
    // Applied through the one Run presets menu in the Settings header; Controllers decides App's controller group.
    const menu=`document.querySelector('.component-settings-card .run-presets-menu')`;
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);await until(`!!${menu}?.querySelector('[data-presets-button]:not(:disabled)')`);
    for(const [id,controllers] of [[no.id,false],[yes.id,true]] as const){
      await evaluate(`${menu}.querySelector('[data-presets-button]').click()`);await until(`!!${menu}.querySelector('[data-preset-id="${id}"]')`);
      await evaluate(`${menu}.querySelector('[data-preset-id="${id}"]').click()`);
      await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(v=>v.values.general.inputs.includes('controller')===${controllers})`);
      await until(`!!document.querySelector('[data-settings-key="app"] [data-controller-group]')===${controllers}`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [data-tab]')].map(e=>e.dataset.tab)`),['general','app']);
    }
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    for(const choice of ['host:','webxr:']) {
      await evaluate(`document.querySelector('[data-choice="${choice}"]').click()`);
      await until(`!!document.querySelector('[name="inputs"]')&&!document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
      await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>${choice==='host:'?'!p.manifest.target':"p.manifest.target==='webxr'"}&&!p.manifest.platform)`);
      await evaluate(`document.querySelector('[name="inputs"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      if(!await evaluate(`JSON.parse(document.querySelector('[name="inputs"]').value).includes('mouse')`)) {
        await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='Mouse').click()`);
        await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.inputs?.includes('mouse'))`);
      }
      assert.equal(await evaluate(`(()=>{[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='Mouse').click();return !!document.querySelector('.settings-section-tabs [data-tab="mouse"]');})()`),false,`${choice}: the same live mechanism hides MOUSE`);
      await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>!p.manifest.inputs?.includes('mouse'))`);
      await evaluate(`document.querySelector('#project-tools').focus();document.body.click()`);
    }
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);await until(`!!document.querySelector('[name="headsetInputs"]')`);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.platform==='headset')`);
    await evaluate(`document.querySelector('[name="headsetInputs"]').closest('.dropdown').querySelector('.dropdown-btn').click();[...document.querySelectorAll('.dropdown-list [role="option"]')].find(e=>e.textContent.trim()==='Controllers').click();document.body.click()`);
    await until(`fetch('/api/projects/launcher').then(r=>r.json()).then(p=>p.manifest.headset?.controllers===false)`);
    await navigate(f.server.url,`!!document.querySelector('[name="headsetInputs"]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [data-tab]')].map(e=>e.dataset.tab)`),['run','ui kit']);
    assert.equal(await evaluate(`document.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab`),'run','a remembered hidden tab cannot return on reload');
  });
});
