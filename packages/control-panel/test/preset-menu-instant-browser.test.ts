import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {REPO} from '../src/env.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';
import {withBrowser,sleep} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('shared preset menus open instantly, refresh without disabling and do not reopen after dismissal',{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000},async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'preset-instant'}),app=createServer({repo:REPO,workspace,port:await freePort()});
  app.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});app.server.listen(app.port,'127.0.0.1');await once(app.server,'listening');
  onTeardown(t,()=>app.close());
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(app.url+'design?case=main',`document.getElementById('example-icon-setup')&&!document.querySelector('[data-page-pending]')`);
    await evaluate(`import('/features/shell/preset-menu.js').then(({mountPresetMenu})=>{const slot=document.createElement('div');slot.id='instant-presets';document.body.append(slot);globalThis.menuReads=0;globalThis.selectedPresets=[];globalThis.presetMenu=mountPresetMenu(slot,{load:async()=>{menuReads++;await new Promise(resolve=>{globalThis.releaseRead=resolve});return{revision:1,selected:'default',presets:[{id:'default',name:'Default'},{id:'other',name:'Other'}]};},mutate:async(op,args,state)=>({...state,revision:2,selected:args.id}),onSelected:async id=>selectedPresets.push(id),reset:async()=>{}});});`);
    for(let i=0;i<40&&!await evaluate(`typeof releaseRead==='function'`);i++)await sleep(10);
    assert.deepEqual(await evaluate(`(()=>{const button=document.querySelector('#instant-presets [data-presets-button]');button.click();return[button.disabled,button.getAttribute('aria-expanded'),document.querySelector('#instant-presets .xrb-preset-menu').hidden,menuReads]})()`),[false,'true',false,1],'cold open is synchronous and shares its pending preload');
    await evaluate(`releaseRead()`);for(let i=0;i<40&&!await evaluate(`document.querySelectorAll('#instant-presets [data-preset-id]').length===2`);i++)await sleep(10);
    assert.deepEqual(await evaluate(`(()=>{const button=document.querySelector('#instant-presets [data-presets-button]');button.click();button.click();return[button.disabled,button.getAttribute('aria-expanded'),document.querySelectorAll('#instant-presets [data-preset-id]').length]})()`),[false,'true',2],'cached options remain immediately interactive during refresh');
    await sleep(10);await evaluate(`document.querySelector('#instant-presets [data-presets-button]').click();releaseRead()`);await sleep(30);
    assert.equal(await evaluate(`document.querySelector('#instant-presets .xrb-preset-menu').hidden`),true,'a late read cannot reopen a dismissed menu');
    await evaluate(`document.querySelector('#instant-presets [data-presets-button]').click()`);await sleep(10);
    await evaluate(`document.querySelector('#instant-presets [data-preset-id=other]').click();releaseRead()`);await sleep(30);
    assert.deepEqual(await evaluate(`selectedPresets`),['other'],'a selected cached item is not overwritten by an older refresh');
    await evaluate(`presetMenu.dispose()`);
  });
});
