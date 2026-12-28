import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('all shared preset kinds use Save preset, an empty new name and guarded submission', { skip: !process.env.XRB_TEST_BROWSER, timeout:BROWSER_STARTUP_MS + 60000 }, async t => {
  const f=await componentSettingsFixture(t);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(f.server.url,`!!document.querySelector('#detail')`);
    const until=async(s:string)=>{for(let i=0;i<120;i++){if(await evaluate(s))return;await sleep(50);}assert.fail(s);};
    for(const [index,noun] of ['Run','Controller mapping','Hands','Debug','UI Kit',''].entries()) {
      await evaluate(`(async()=>{const {mountPresetMenu}=await import('/features/shell/preset-menu.js');const slot=document.createElement('span');slot.id='save-probe';document.body.append(slot);window.__saved=[];window.__probeState={presets:[{id:'existing',name:'Existing'}],selected:'custom'};window.__probe=mountPresetMenu(slot,{noun:${JSON.stringify(noun)},load:async()=>window.__probeState,mutate:async(op,args,state)=>{window.__saved.push({op,args});if(op==='save'&&!args.id)window.__probeState={presets:[...state.presets,{id:'created',name:args.name}],selected:'created'};return window.__probeState;},reset:async()=>{}});window.__probe.refresh(window.__probeState);slot.querySelector('[data-presets-button]').click();slot.querySelector('[data-preset-store]').click();})()`);
      assert.deepEqual(await evaluate(`(()=>{const d=document.querySelector('.ds-preset-save'),n=d.querySelector('[data-preset-save-name]');return{title:d.querySelector('h3').textContent,label:d.getAttribute('aria-label'),name:n.value,focused:document.activeElement===n,disabled:d.querySelector('[data-preset-save-ok]').disabled};})()`),{title:'Save preset',label:'Save preset',name:'',focused:true,disabled:true});
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter'});
      assert.equal(await evaluate(`window.__saved.length`),0);
      await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='   ';n.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-save-ok]').disabled`),true);
      await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='  Profile ${index}  ';n.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-save-ok]').disabled`),false);
      await evaluate(`document.querySelector('[data-preset-save-ok]').click()`);await until(`window.__saved.length===1&&!document.querySelector('#save-probe [data-presets-button]').disabled`);
      assert.deepEqual(await evaluate(`window.__saved[0]`),{op:'save',args:{name:`Profile ${index}`}});
      await evaluate(`document.querySelector('#save-probe [data-presets-button]').click();document.querySelector('#save-probe [data-preset-store]').click()`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-save-name-field]').hidden&&!document.querySelector('[data-preset-save-ok]').disabled`),true,'existing target remains directly savable');
      assert.equal(await evaluate(`document.activeElement.matches('[data-preset-save-ok]')`),true,'Save keeps initial focus for an existing target');
      await evaluate(`(()=>{const t=document.querySelector('[data-preset-save-target]');t.value='';t.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-save-name]').value`),'');assert.equal(await evaluate(`document.querySelector('[data-preset-save-ok]').disabled`),true);
      assert.equal(await evaluate(`document.activeElement.matches('[data-preset-save-name]')`),true,'choosing a new target focuses the name');
      await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Existing';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-save-error]').textContent`),'A preset with this name already exists.');assert.equal(await evaluate(`window.__saved.length`),1);
      await evaluate(`document.querySelector('[data-preset-save-cancel]').click();window.__probe.dispose();document.querySelector('#save-probe').remove()`);
    }
  });
});

test('startup inventory Refreshing predates Save preset and recovers when its reads settle', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await componentSettingsFixture(t);f.server.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const read=fetch;window.__inventoryReads=0;window.__releaseInventory=[];window.__holdInventory=true;window.fetch=async(...args)=>{const u=new URL(String(args[0]),location.href);if(['/api/plugins','/api/monitors'].includes(u.pathname)){window.__inventoryReads++;if(window.__holdInventory)await new Promise(r=>window.__releaseInventory.push(r));}return read(...args);};})()`});
    const until=async(s:string)=>{for(let i=0;i<160;i++){if(await evaluate(s))return;await sleep(50);}assert.fail(s);};
    await navigate(f.server.url,`!!document.querySelector('.component-settings-card .run-presets [data-presets-button]')`);
    await until(`!!document.querySelector('#component-settings [name="display"]')&&!!document.querySelector('#component-settings [name="inputs"]')`);
    assert.equal(await evaluate(`document.querySelector('.runtime-settings').textContent.includes('Refreshing')`),true);
    await until(`window.__inventoryReads>0`);
    const before=await evaluate(`window.__inventoryReads`);
    await evaluate(`document.querySelector('.component-settings-card .run-presets [data-presets-button]').click()`);await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    assert.equal(await evaluate(`document.querySelector('.ds-preset-save h3').textContent`),'Save preset');assert.equal(await evaluate(`window.__inventoryReads`),before,'opening the dialog starts no inventory refresh');
    await evaluate(`document.querySelector('[data-preset-save-cancel]').click();window.__holdInventory=false;for(const done of window.__releaseInventory)done()`);
    await until(`!document.querySelector('.runtime-settings').textContent.includes('Refreshing')`);
    const ready=await evaluate(`window.__inventoryReads`);
    await evaluate(`document.querySelector('.component-settings-card .run-presets [data-presets-button]').click()`);await until(`!!document.querySelector('.run-presets [data-preset-store]')`);await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    assert.equal(await evaluate(`document.querySelector('.runtime-settings').textContent.includes('Refreshing')`),false);assert.equal(await evaluate(`window.__inventoryReads`),ready);
    await evaluate(`document.querySelector('[data-preset-save-cancel]').click()`);
  });
});
