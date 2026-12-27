import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root=await temporaryDirectory(t,{prefix:'shared-controls'});
  const app=createServer({repo:REPO,workspace:root,port:await freePort()});
  app.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});
  app.server.listen(app.port,'127.0.0.1');await once(app.server,'listening');
  onTeardown(t,()=>app.close());
  return app;
}

test('Overlay defaults use Center, precise linked opacity and a readable click-to-record shortcut', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000},async t=>{
  const app=await fixture(t);
  await withBrowser(async({navigate,evaluate,send})=>{
    const wait=async(expression:string)=>{for(let i=0;i<150;i++){if(await evaluate(expression))return;await sleep(25)}assert.fail(expression)};
    await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
    // The shortcut and position use different stores, so shortcut readiness cannot prove the position was saved.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const response = fetch(input, init);
        if (!window.observeCenterSave || init?.method !== 'PUT' || new URL(input, location.href).pathname !== '/api/debug/presets') return response;
        const overlay = JSON.parse(init.body).document.overlay;
        if (overlay?.position !== 'center' || overlay?.align !== 'center') return response;
        return response.then(result => { window.centerSaveStatus = result.status; return result; });
      };
    })()` });
    await navigate(app.url+'debug/',`!!document.querySelector('#debug-overlay-shortcut')&&!document.querySelector('[data-page-pending]')`);
    await evaluate(`document.querySelector('#debug-overlay-tab').click()`);
    await evaluate(`document.querySelector('#debug-overlay-position button').click()`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.ds-select-options [role=option]')).map(o=>o.textContent.replace('✓',''))`),['Top','Center','Bottom','Left','Center','Right']);
    assert.equal(await evaluate(`document.querySelectorAll('.ds-select-options [role=separator]').length`),1);
    assert.ok(await evaluate(`(()=>{const trigger=document.querySelector('#debug-overlay-position button').getBoundingClientRect(),size=document.querySelector('#debug-overlay-size').parentElement.getBoundingClientRect(),menu=document.querySelector('.ds-select-options').getBoundingClientRect();return Math.abs(trigger.width-size.width)<1&&Math.abs(menu.width-trigger.width)<1&&Math.abs(menu.left-trigger.left)<1&&menu.top>=trigger.bottom})()`),'Position geometry: '+JSON.stringify(await evaluate(`(()=>{const trigger=document.querySelector('#debug-overlay-position button').getBoundingClientRect(),size=document.querySelector('#debug-overlay-size').parentElement.getBoundingClientRect(),menu=document.querySelector('.ds-select-options').getBoundingClientRect();return{trigger:trigger.toJSON(),size:size.toJSON(),menu:menu.toJSON()}})()`)));
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ds-select-options [aria-selected=true]')).backgroundColor`),'rgba(0, 0, 0, 0)');
    assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('.ds-select-check'),s=getComputedStyle(c);return[c.textContent,s.width,s.height,s.borderBottomWidth]})()`),['','7px','4px','2px']);
    await evaluate(`document.querySelector('.ds-select-options [data-value="vertical:top"]').click();document.querySelector('#debug-overlay-position button').click();document.querySelector('.ds-select-options [data-value="horizontal:right"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-position button').textContent`),'Top · Right');
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-shortcut').textContent`),'Ctrl+D');
    await evaluate(`{const p=document.querySelector('#debug-overlay-opacity-percent');p.value='37';p.dispatchEvent(new Event('input',{bubbles:true}));p.dispatchEvent(new Event('change',{bubbles:true}));}`);
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-opacity').value`),'0.37');
    await evaluate(`document.querySelector('#debug-overlay-opacity-percent').closest('.ds-number-control').querySelector('[data-number-step=up]').click()`);
    await wait(`document.querySelector('#debug-overlay-opacity').value==='0.38'`);
    for(let i=0;i<100;i++){const s=await fetch(app.url+'api/debug/presets').then(r=>r.json());if(s.document.overlay.opacity===.38)break;if(i===99)assert.fail('opacity not saved');await sleep(20)}
    await evaluate(`window.observeCenterSave = true; document.querySelector('#debug-overlay-position button').click();document.querySelector('.ds-select-options [data-value="vertical:center"]').click();document.querySelector('#debug-overlay-position button').click();document.querySelector('.ds-select-options [data-value="horizontal:center"]').click()`);
    await evaluate(`document.querySelector('#debug-overlay-shortcut').click()`);
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-shortcut').textContent`),'Press shortcut…');
    await evaluate(`document.querySelector('#debug-overlay-shortcut').dispatchEvent(new KeyboardEvent('keydown',{key:'k',code:'KeyK',altKey:true,bubbles:true,cancelable:true}))`);
    await wait(`document.querySelector('#debug-overlay-shortcut').textContent==='Alt+K'&&!document.querySelector('#debug-overlay-shortcut').disabled`);
    assert.equal((await fetch(app.url+'api/debug/shortcut').then(r=>r.json())).shortcut,'Alt+KeyK');
    await evaluate(`document.querySelector('#debug-overlay-shortcut').click();document.querySelector('#debug-overlay-shortcut').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}))`);
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-shortcut').textContent`),'Alt+K');
    await wait(`Number.isInteger(window.centerSaveStatus)`);
    assert.equal(await evaluate('window.centerSaveStatus'), 200, 'the presets API saved both Center axes before reload');
    await navigate(app.url+'debug/',`document.querySelector('#debug-overlay-shortcut')?.textContent==='Alt+K'&&!document.querySelector('[data-page-pending]')`);
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-position button').textContent`),'Center');
    assert.equal(await evaluate(`document.querySelector('#debug-overlay-opacity-percent').value`),'38');
    await navigate(app.url+'settings/',`!!document.querySelector('#settings-content')&&!document.querySelector('[data-page-pending]')`);
    assert.equal(await evaluate(`document.querySelectorAll('#settings-content [data-settings-module="debug"],#settings-content input[data-shortcut]').length`),0,JSON.stringify(await evaluate(`Array.from(document.querySelectorAll('#settings-content [data-settings-module="debug"],#settings-content input[data-shortcut]')).map(e=>e.outerHTML.slice(0,700))`)));
  });
});

test('Debug and Hands reuse the icon preset menu without losing names, defaults, saved cards or reset semantics', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const app=await fixture(t);
  await withBrowser(async({navigate,evaluate,send})=>{
    const wait=async(expression:string)=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(30)}assert.fail(expression)};
    await navigate(app.url+'debug/',`!!document.querySelector('#debug-presets [data-presets-button]') && !document.querySelector('#debug-root').hidden&&!document.querySelector('[data-page-pending]')`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.debug-panel-tabs [role=tab]')).map(t=>t.textContent)`),['Widgets','Overlay']);
    await evaluate(`window.originalWidget=document.querySelector('#debug-board .app-debug-card')`);
    const open=async()=>{await evaluate(`document.querySelector('#debug-presets [data-presets-button]').click()`);await wait(`!document.querySelector('.debug-presets-menu').hidden && document.querySelectorAll('.debug-presets-menu [data-preset-id]').length>0`)};
    // Save preset… → "New preset…" with a name: the only way to add a preset.
    const saveNew=(prefix:string,name:string)=>evaluate(`(()=>{document.querySelector('.${prefix}-presets-menu [data-preset-store]').click();const d=document.querySelector('.${prefix}-preset-save[open]'),t=d.querySelector('[data-preset-save-target]');t.value='';t.dispatchEvent(new Event('change',{bubbles:true}));const input=d.querySelector('[data-preset-save-name]');input.value=${JSON.stringify(name)};input.dispatchEvent(new Event('input',{bubbles:true}));d.querySelector('[data-preset-save-ok]').click()})()`);
    const context=async(id:string)=>evaluate(`Array.from(document.querySelectorAll('.debug-presets-menu [data-preset-id]')).find(b=>b.dataset.presetId===${JSON.stringify(id)}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:200}))`);
    await open();
    assert.equal(await evaluate(`window.originalWidget===document.querySelector('#debug-board .app-debug-card')`),true,'opening a read-only menu does not remount live widgets');
    assert.equal(await evaluate(`document.activeElement.dataset.presetId`),'performance');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});
    assert.equal(await evaluate(`document.activeElement.dataset.presetId`),'cameras');
    await evaluate(`document.activeElement.click()`);await wait(`document.querySelector('#debug-root').dataset.debugPreset==='cameras'`);
    await open();await saveNew('debug','Diagnostic board');
    await wait(`document.querySelector('#debug-root').dataset.debugPreset!=='cameras' && document.querySelector('.debug-presets-menu').hidden`);
    const id=await evaluate(`document.querySelector('#debug-root').dataset.debugPreset`);
    await open();
    const menuSize=await evaluate(`(()=>{const r=document.querySelector('.debug-presets-menu').getBoundingClientRect();return [r.width,r.height]})()`);
    const originalFont=await evaluate(`getComputedStyle(document.querySelector('.debug-presets-menu [data-preset-name="Diagnostic board"]')).fontSize`);
    await context(id);await evaluate(`document.querySelector('.debug-presets-context [data-preset-action=rename]').click()`);
    assert.deepEqual(await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('[data-preset-input]'));return[s.fontSize,s.fontWeight]})()`),[originalFont,'400']);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.ds-name-editor-actions button')).map(b=>b.hasAttribute('data-name-cancel')?'cancel':'apply')`),['apply','cancel']);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-preset-input]')).paddingLeft`),'6px','preset rename uses normal field padding rather than preserving the grip indent');
    for(const selector of ['[data-preset-apply]','[data-preset-cancel]']){
      const point=await evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('${selector}')).color`),await evaluate(`getComputedStyle(document.body).color`),'rename action hover uses neutral foreground, not accent blue');
    }
    assert.deepEqual(await evaluate(`(()=>{const r=document.querySelector('.debug-presets-menu').getBoundingClientRect();return [r.width,r.height]})()`),menuSize,'inline rename never expands the menu');
    assert.ok(await evaluate(`document.querySelector('.debug-presets-menu [data-preset-input]').getBoundingClientRect().height<=30`));
    assert.ok(await evaluate(`(()=>{const i=document.querySelector('[data-preset-input]'),p=i.closest('.ds-preset-edit'),r=p.getBoundingClientRect(),s=getComputedStyle(p),f=i.getBoundingClientRect();return Math.abs(f.left-r.left-parseFloat(s.paddingLeft))<.5&&Math.abs(f.right-r.right+parseFloat(s.paddingRight))<.5})()`),'Debug rename uses the entire available row width');
    await evaluate(`document.querySelector('.debug-presets-menu [data-preset-input]').value='Discard me';document.querySelector('.debug-presets-menu [data-preset-cancel]').click()`);
    assert.ok(await evaluate(`!!document.querySelector('.debug-presets-menu [data-preset-name="Diagnostic board"]')`),'Cancel preserves the saved name');
    await context(id);await evaluate(`document.querySelector('.debug-presets-context [data-preset-action=rename]').click();document.querySelector('.debug-presets-menu [data-preset-input]').value='Renamed board';document.querySelector('.debug-presets-menu [data-preset-apply]').click()`);
    await wait(`!!document.querySelector('.debug-presets-menu [data-preset-name="Renamed board"]')`);
    await context(id);assert.equal(await evaluate(`!!document.querySelector('[data-preset-action=default]')`),false);
    const { document: beforeDrag } = await fetch(app.url+'api/debug/presets').then(r=>r.json());
    await evaluate(`{const menu=document.querySelector('.debug-presets-menu'),from=menu.querySelector('[data-preset-name="Renamed board"]'),to=menu.querySelector('[data-preset-id]'),r=to.getBoundingClientRect(),dataTransfer=new DataTransfer();from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));to.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer,clientY:r.top+1}));to.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer,clientY:r.top+1}));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));}`);
    await wait(`document.querySelector('.debug-presets-menu [data-preset-id]')?.dataset.presetId===${JSON.stringify(id)}&&!document.querySelector('[data-presets-button]').disabled`);
    const reordered=await fetch(app.url+'api/debug/presets').then(r=>r.json());assert.equal(reordered.document.defaultPreset,beforeDrag.defaultPreset);assert.equal(reordered.document.presets[0].id,id);
    assert.equal(await evaluate(`document.querySelector('.debug-presets-menu').textContent.includes('(default)')`),false);
    await context(id);await evaluate(`document.querySelector('.debug-presets-context [data-preset-action=duplicate]').click()`);await wait(`document.querySelector('.debug-presets-menu').hidden`);
    const copy=await evaluate(`document.querySelector('#debug-root').dataset.debugPreset`);assert.notEqual(copy,id);
    await open();await context(copy);await evaluate(`document.querySelector('.debug-presets-context [data-preset-action=delete]').click()`);
    assert.equal(await evaluate(`document.querySelector('.debug-presets-context [data-preset-action=delete]').textContent`),'Confirm delete');
    await evaluate(`document.querySelector('.debug-presets-context [data-preset-action=delete]').click()`);await wait(`document.querySelector('#debug-root').dataset.debugPreset==='~custom'`);
    // Deleting the preset in use keeps its widgets on the board as Custom values.
    assert.ok((await fetch(app.url+'api/debug/presets').then(r=>r.json())).document.custom,'the deleted preset values became Custom');
    await open();await evaluate(`document.querySelector('.debug-presets-menu [data-preset-reset]').click()`);await wait(`document.querySelector('.debug-presets-menu').hidden && !document.querySelector('[data-presets-button]').disabled`);
    const stored=await fetch(app.url+'api/debug/presets').then(r=>r.json());
    assert.ok(stored.document.presets.some(p=>p.id===id&&p.name==='Renamed board'),'reset retains authored presets');
    assert.deepEqual(stored.document.presets.filter(p=>p.name==='Performance').length,1);
    await navigate(app.url+'hands/',`!!document.querySelector('[data-presets-button]') && !!document.querySelector('[data-field="sizeFactor"]')?.value&&!document.querySelector('[data-page-pending]')`);
    await evaluate(`document.querySelector('[data-presets-button]').click()`);await wait(`!document.querySelector('.hands-presets-menu').hidden && !!document.querySelector('.hands-presets-menu [data-preset-store]')`);
    assert.equal(await evaluate(`document.querySelectorAll('.hands-presets-menu [data-preset-id]').length`),0,'like Debug, Hands lists only added presets');
    assert.equal(await evaluate(`document.querySelector('.hands-presets-menu').classList.contains('ds-preset-menu')`),true);
    assert.equal(await evaluate(`import('/design-system/design-system.js').then(({iconSvg})=>{const e=document.createElement('div');e.innerHTML=iconSvg('presets');return e.innerHTML===document.querySelector('[data-presets-button]').innerHTML})`),true);
    await saveNew('hands','First hands');
    await wait(`!document.querySelector('[data-presets-button]')?.disabled&&document.querySelector('.hands-presets-menu')?.hidden`);
    await evaluate(`document.querySelector('[data-presets-button]').click()`);await wait(`!!document.querySelector('[data-preset-name="First hands"]')`);
    const handsId=await evaluate(`document.querySelector('[data-preset-name="First hands"]').dataset.presetId`);
    await evaluate(`document.querySelector('[data-preset-name="First hands"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:200}));document.querySelector('.hands-presets-context [data-preset-action=rename]').click()`);
    assert.ok(await evaluate(`(()=>{const i=document.querySelector('[data-preset-input]'),p=i.closest('.ds-preset-edit'),r=p.getBoundingClientRect(),s=getComputedStyle(p),f=i.getBoundingClientRect();return Math.abs(f.left-r.left-parseFloat(s.paddingLeft))<.5&&Math.abs(f.right-r.right+parseFloat(s.paddingRight))<.5})()`),'Hands rename uses the same full row width as Debug');
    await evaluate(`document.querySelector('[data-preset-cancel]').click()`);
    await saveNew('hands','Second hands');
    await wait(`!document.querySelector('[data-presets-button]')?.disabled&&document.querySelector('.hands-presets-menu')?.hidden`);
    await evaluate(`document.querySelector('[data-presets-button]').click()`);await wait(`!!document.querySelector('[data-preset-name="Second hands"]')`);
    const secondId=await evaluate(`document.querySelector('[data-preset-name="Second hands"]').dataset.presetId`);
    if (process.env.XRB_PRESET_PROOF && process.env.XRB_TEST_ROOT) {
      const clip=await evaluate(`(()=>{const b=document.querySelector('.hands-presets-menu').getBoundingClientRect();return {x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16,scale:1}})()`);
      const {data}=await send('Page.captureScreenshot',{format:'png',clip});
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`${process.env.XRB_PRESET_PROOF}-hands.png`),Buffer.from(data,'base64'));
    }
    await evaluate(`{const row=document.querySelector('[data-preset-name="Second hands"]');row.focus();row.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,cancelable:true,bubbles:true}));}`);
    await wait(`document.querySelector('.hands-presets-menu [data-preset-id]')?.dataset.presetId===${JSON.stringify(secondId)}&&!document.querySelector('[data-presets-button]').disabled`);
    await evaluate(`document.querySelector('[data-preset-name="Second hands"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,cancelable:true,bubbles:true}))`);
    await wait(`document.querySelector('.hands-presets-menu [data-preset-id]')?.dataset.presetId===${JSON.stringify(handsId)}&&!document.querySelector('[data-presets-button]').disabled`);
    await evaluate(`{const from=document.querySelector('[data-preset-name="Second hands"]'),to=document.querySelector('[data-preset-name="First hands"]'),r=to.getBoundingClientRect(),dataTransfer=new DataTransfer();from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));to.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer,clientY:r.top+1}));to.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer,clientY:r.top+1}));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));}`);
    await wait(`document.querySelector('.hands-presets-menu [data-preset-id]')?.dataset.presetId===${JSON.stringify(secondId)}&&!document.querySelector('[data-presets-button]').disabled`);
    const hands=await fetch(app.url+'api/hands/presets').then(r=>r.json());assert.deepEqual(hands.presets.map((p:{id:string})=>p.id),['default',secondId,handsId],'the base settings stay first');assert.equal(hands.selected,secondId);
    await navigate(app.url+'hands/',`!!document.querySelector('[data-presets-button]')&&!document.querySelector('[data-page-pending]')`);await evaluate(`document.querySelector('[data-presets-button]').click()`);await wait(`document.querySelector('.hands-presets-menu [data-preset-id]')?.dataset.presetId===${JSON.stringify(secondId)}`);
    assert.equal(app.panel.jobs.list().length,0);
  });
});

test('shared ranges cover plain, filled, hue, disabled and dynamic inputs with native values and distinct fill', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const app=await fixture(t);
  await withBrowser(async({navigate,evaluate,send})=>{
    const wait=async(expression:string)=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(30)}assert.fail(expression)};
    await navigate(app.url+'design?page=slider',`!!document.querySelector('#example-range-plain.ds-range')&&!document.querySelector('[data-page-pending]')`);
    assert.ok(await evaluate(`['#example-range','#example-range-plain','#example-range-hue'].every(s=>document.querySelector(s).getBoundingClientRect().height===16)`));
    await wait(`document.querySelector('#example-range').style.getPropertyValue('--range-progress')==='40%'`);
    assert.equal(await evaluate(`document.querySelector('#example-range-plain').style.getPropertyValue('--range-progress')`),'0%');
    assert.equal(await evaluate(`document.querySelector('#example-range-hue').style.getPropertyValue('--range-progress')`),'0%');
    assert.ok(await evaluate(`getComputedStyle(document.querySelector('#example-range')).getPropertyValue('--range-fill-color').includes('35%')`),'filled track uses a subdued color, not the thumb accent');
    await evaluate(`document.querySelector('#example-range').value='90'`);await wait(`document.querySelector('#example-range').style.getPropertyValue('--range-progress')==='90%'`);
    await evaluate(`document.querySelector('#example-range-plain').focus()`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
    assert.equal(await evaluate(`document.querySelector('#example-range-plain').value`),'41');
    await evaluate(`const input=document.createElement('input');input.type='range';input.id='dynamic-shared-range';input.min='-10';input.max='10';input.step='.5';input.value='0';input.dataset.dsRangeFill='';document.querySelector('.design-page').append(input)`);
    await wait(`document.querySelector('#dynamic-shared-range').classList.contains('ds-range') && document.querySelector('#dynamic-shared-range').style.getPropertyValue('--range-progress')==='50%'`);
    await evaluate(`document.querySelector('#dynamic-shared-range').value='200'`);await wait(`document.querySelector('#dynamic-shared-range').style.getPropertyValue('--range-progress')==='100%'`);
    assert.equal(await evaluate(`document.querySelector('#dynamic-shared-range').value`),'10','native clamping remains intact');
    assert.equal(await evaluate(`document.querySelector('input[type=range][disabled]').disabled`),true);
    assert.equal(app.panel.jobs.list().length,0);
  });
});
