import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';

test('Theme has no Cursor beside it (Cursor is per app); plugin groups keep their dividers and field spacing', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t=>{
  const root=await temporaryDirectory(t,{prefix:'settings-divider'}),core=path.join(root,'core'),plugin=path.join(root,'plugins/mock-input');
  await fs.mkdir(core);await fs.mkdir(plugin,{recursive:true});
  await fs.writeFile(path.join(plugin,'xrb-plugin.json'),JSON.stringify({title:'Mock settings',type:'input',version:'1.0.0',settings:[
    {key:'enabled',label:'Enabled',section:'First group',type:'boolean',default:true},
    {key:'amount',label:'Amount',section:'Second group',type:'number',default:2,min:0,max:10,hint:'A regular number field description.'},
    {key:'mode',label:'Mode',section:'Second group',type:'select',default:'one',options:[{value:'one',label:'One'}],hint:'A regular dropdown description.'},
  ]}));
  const port=await freePort(),panel=createServer({repo:core,workspace:root,port});await new Promise<void>(r=>panel.server.listen(port,'127.0.0.1',r));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(panel.url+'settings/',`!!document.querySelector('#panel-appearance') && !!document.querySelector('[data-plugin-settings]')`);
    assert.equal(await evaluate(`!!document.querySelector('#app-preferences, [name=cursor]')`),false,'the Settings page has no global Cursor');
    const helpGeometry=()=>evaluate(`(()=>{const get=input=>{const label=input.closest('label'),control=label.querySelector('.dropdown,.xrb-number-control')||input,help=label.querySelector(':scope > .xrb-help:not(.field-error)');return {component:label.classList.contains('xrb-field-label'),gap:help.getBoundingClientRect().top-control.getBoundingClientRect().bottom,expected:parseFloat(getComputedStyle(label).rowGap),width:help.getBoundingClientRect().width-control.getBoundingClientRect().width};};return {select:get(document.querySelector('[data-plugin-settings] [name=mode]')),number:get(document.querySelector('[data-plugin-settings] [name=amount]'))};})()`);
    for(const width of [1500,900,390]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      const help=await helpGeometry();
      for(const field of [help.select,help.number]){assert.equal(field.component,true);assert.ok(Math.abs(field.gap-field.expected)<0.2);assert.ok(Math.abs(field.width)<0.2);}
      assert.equal(help.select.gap,help.number.gap);
    }
    const group=await evaluate(`(()=>{const g=document.querySelector('[data-plugin-settings] .settings-section.xrb-section-divider');return {border:getComputedStyle(g).borderTopWidth,text:g.textContent};})()`);
    assert.equal(group.border,'1px');assert.equal(group.text,'Second group');
    assert.deepEqual(await evaluate(`(() => {
      const heading = document.querySelector('[data-plugin-settings] .settings-section.xrb-section-divider');
      return [heading.getBoundingClientRect().top - heading.previousElementSibling.getBoundingClientRect().bottom, getComputedStyle(heading).paddingTop];
    })()`), [16, '12px']);
    await evaluate(`const theme=document.querySelector('#panel-appearance [name=theme]');theme.value='dark';theme.dispatchEvent(new Event('change',{bubbles:true}))`);
    assert.equal(await evaluate(`localStorage.getItem('panel.theme')`),'dark');
    await fs.access(path.join(root,'.xrb/app-settings.json')).then(()=>assert.fail('Theme must stay browser-local'),()=>{});
    await navigate(panel.url+'settings/',`!!document.querySelector('#panel-appearance')`);
    assert.equal(await evaluate(`document.querySelector('#panel-appearance [name=theme]').value`),'dark');
  });
});
