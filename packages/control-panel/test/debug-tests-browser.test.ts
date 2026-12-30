import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Debug Test: choose a later part and stop in its preparation dialog without launching the package', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS+90000}, async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'debug-test-ui'});
  const panel=createServer({repo:REPO,workspace,diagnosticsDir:path.join(workspace,'diagnostics'),port:await freePort()});
  await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve));t.after(()=>panel.close());
  const wait=async(evaluate:(expression:string)=>Promise<unknown>,expression:string)=>{for(const end=Date.now()+20000;Date.now()<end;){if(await evaluate(expression))return;await sleep(50);}assert.fail(expression);};
  const resultTab=(label:string)=>`Array.from(document.querySelectorAll('[role=tablist][aria-label="Test results"] [role=tab]')).find(b=>b.firstChild?.textContent?.trim()===${JSON.stringify(label)})`;
  const button=(label:string)=>`Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')===${JSON.stringify(label)} || (b.firstChild?.textContent??'').trim()===${JSON.stringify(label)} || b.textContent.trim()===${JSON.stringify(label)}) && b.getClientRects().length)`;
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.protocol==='http:') localStorage.setItem('panel.selected','bundled:ui-kit');`});
    await navigate(panel.url+'debug/#test',`!!document.querySelector('[aria-label="Case catalog"]')`);
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:false,deviceScaleFactor:1});
    const catalogSize = await evaluate(`(() => {
      const catalog = document.querySelector('[aria-label="Case catalog"]'), list = catalog.querySelector('.ds-sidebar-list');
      const cards = [catalog, ...document.querySelectorAll('#debug-test-workspace .ds-card-stack > .card')];
      const sides = card => { const s = getComputedStyle(card); return [s.paddingLeft, s.paddingRight, s.paddingBottom].join(' '); };
      return {height:list.getBoundingClientRect().height, contentHeight:list.scrollHeight, paddings:cards.map(sides), tops:cards.map(card=>getComputedStyle(card).paddingTop)};
    })()`);
    // The approved narrow prototype caps the scrolling list, not the card that also holds its search controls.
    assert.equal(catalogSize.height,138);
    assert.ok(catalogSize.contentHeight > catalogSize.height);
    assert.deepEqual([...new Set(catalogSize.paddings)],['12px 12px 12px']);
    // The catalog's heading row sits on its top edge, as the Apps sidebar's does; the cards keep their 12 px.
    assert.deepEqual([catalogSize.tops[0], ...new Set(catalogSize.tops.slice(1))],['0px','12px']);
    await evaluate(`document.querySelector('[aria-label="Search cases"]').click()`);
    await wait(evaluate,`document.activeElement?.type==='search'`);
    await send('Input.insertText',{text:'headset-package'});
    await wait(evaluate,`document.querySelectorAll('[aria-label="Case catalog"] .ds-sidebar-list-item').length===1`);
    await evaluate(`document.querySelector('.ds-sidebar-list-item').click()`);
    await evaluate(`${resultTab('Results')}.click()`);await wait(evaluate,`!!document.querySelector('#test-results .empty-note')`);assert.equal(await evaluate(`document.querySelector('#test-results .empty-note').textContent`),'Run this test to see its results.');
    await evaluate(`${resultTab('Tests')}.click()`);
    await wait(evaluate,`!!${button('Open with Wi-Fi off')}`);
    const layout = await evaluate(`(() => {
      const rect = el => el.getBoundingClientRect();
      const catalog = rect(document.querySelector('[aria-label="Case catalog"]'));
      const platform = rect(document.querySelector('[aria-label="Platform"]'));
      const part = rect(${button('Open with Wi-Fi off')});
      const strip = document.querySelector('[role="tablist"][aria-label="Test results"]'), card = strip.closest('.card');
      return {viewport:innerWidth, page:document.scrollingElement.scrollWidth, catalogBottom:catalog.bottom,
        platformTop:platform.top, partLeft:part.left, partRight:part.right,
        resultsTop:rect(strip).top, cardInnerTop:rect(card).top + card.clientTop};
    })()`);
    assert.equal(layout.page,layout.viewport,'The narrow Debug Test workspace must not require sideways scrolling');
    assert.equal(layout.resultsTop,layout.cardInnerTop,'The Test results strip must meet the card’s inner top edge');
    assert.ok(layout.catalogBottom <= layout.platformTop && layout.partLeft >= 0 && layout.partRight <= layout.viewport,
      'The approved narrow view stacks the catalog above setup and the selectable parts');
    await evaluate(`${button('Open with Wi-Fi off')}.click()`);
    assert.equal(await evaluate(`${button('Open with Wi-Fi off')}.getAttribute('aria-pressed')`),'true');
    assert.equal(await evaluate(`${button('All steps')}.querySelector('small').textContent`),'3 parts');
    assert.equal(await evaluate(`${button('Still serving after 10 minutes')}.querySelector('small').textContent`),'600 s');
    const playPoint = await evaluate(`(()=>{const r=document.querySelector('#test-run-controls .ds-run-button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...playPoint});
    // The Tests run button says Start and Stop like the Apps run button; the selected test and step are on the page beside it.
    await wait(evaluate,`document.querySelector('[role=tooltip]')?.textContent==='Start'`);
    assert.equal(await evaluate(`document.querySelector('#test-run-controls .ds-run-button').getAttribute('aria-label')`),'Start');
    await evaluate(`document.querySelector('#test-run-controls .ds-run-button').click()`);
    await wait(evaluate,`!!document.querySelector('dialog[open]') && !!${button('Retry preparation')}`);
    assert.equal(await evaluate(`document.querySelector('dialog[open] strong.ds-dialog-title').textContent`),'Prepare test');
    const preparation = await evaluate(`Array.from(document.querySelectorAll('dialog [aria-label="Preparation progress"] li'),li=>li.textContent)`);
    assert.deepEqual(preparation,['1. Check Headset SetupNot ready','2. Prepare UI Kit and check USB','3. Build the headset package','4. Transfer and install','5. Verify the installed package']);
    assert.equal(await evaluate(`document.querySelector('dialog .ds-dialog-corner-actions button').textContent`),'Stop test');
  });
  // Rejoining from a fresh browser has no prior user activation, so Chrome may send a non-cancelable close request.
  await withBrowser(async({navigate,evaluate,send})=>{
    const modal = 'dialog[aria-labelledby="test-run-title"]', header = `document.querySelector('header.ds-app-bar')`, stopButton = `document.querySelector('#test-run-controls .ds-run-button')`;
    type Box = {left:number;top:number;right:number;bottom:number;x:number;y:number};
    const rect = (el:string)=>evaluate(`(()=>{const r=${el}.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,x:r.x+r.width/2,y:r.y+r.height/2};})()`) as Promise<Box>;
    const dialog = `document.querySelector('${modal}')`;
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,mobile:false,deviceScaleFactor:1});
    await navigate(panel.url+'debug/#test',`!!document.querySelector('${modal}[open]') && !!${button('Retry preparation')}`);
    // A keyboard reaches the answers: the dialog takes focus when it opens, as the modal one did.
    assert.equal(await evaluate(`!!document.activeElement?.closest('${modal}')`),true,'The test dialog holds focus when it opens');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.ok(await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>resolve(!!document.querySelector('${modal}[open]'))))`),'Escape must not dismiss a rejoined run');
    // The captain's ask: the running test's dialog neither dims nor blocks the page, so the header's Stop stays pressable
    // beside it, and the header reads Stop and Running with no Pause.
    assert.equal(await evaluate(`${dialog}.matches(':modal')`),false,'The test dialog must not be modal');
    const opened = await rect(dialog), bar = await rect(header);
    assert.ok(opened.top >= bar.bottom,'The test dialog opens below the header, not over it');
    const stop = await rect(stopButton);
    assert.equal(await evaluate(`document.elementFromPoint(${stop.x},${stop.y})?.closest('.ds-run-button')===${stopButton}`),true,'The header Stop is on top and pressable during the test');
    assert.deepEqual(await evaluate(`[${stopButton}.getAttribute('aria-label'),document.querySelector('#test-run-controls [role=status]').textContent,Array.from(${header}.querySelectorAll('.ds-run-pause')).filter(b=>b.getClientRects().length).length]`),['Stop','Running',0]);
    // The captain's ask for capture during a test: the shared capture slot sits in this control, between Stop and the status.
    await wait(evaluate,`!!document.querySelector('#test-run-controls .ds-run-extension .shot-camera')`);
    assert.deepEqual(await evaluate(`(()=>{const parts=Array.from(document.querySelector('#test-run-controls .ds-run-control').children);return [parts[0]===${stopButton},parts.at(-1).matches('.ds-run-status'),parts.slice(1,-1).every(p=>p.matches('.ds-run-extension')),!!document.querySelector('#test-run-controls .shot-camera').getClientRects().length];})()`),[true,true,true,true]);
    // Dragged by its title, the dialog follows the pointer and keeps that place when its content changes.
    const title = await rect(`${dialog}.querySelector('h3')`), from = {x:Math.round(title.left+10),y:Math.round(title.y)};
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...from});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...from,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x-200,y:from.y+40,button:'left'});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:from.x-200,y:from.y+40,button:'left',clickCount:1});
    const dragged = await rect(dialog);
    assert.deepEqual([Math.round(dragged.left-opened.left),Math.round(dragged.top-opened.top)],[-200,40]);
    // A next step that makes the dialog taller keeps it where it was put. Answering here would end this run: a retried
    // preparation that fails again fails the run.
    const room = 800 - 16 - dragged.bottom;
    assert.ok(room >= 8, `room below the dragged dialog to grow into: ${room}`);
    await evaluate(`(async()=>{const next=document.createElement('div');next.id='next-step';next.textContent='A longer next step.';next.style.height='${Math.floor(room / 2)}px';${dialog}.append(next);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})()`);
    assert.deepEqual(await rect(dialog).then(r=>[r.left,r.top]),[dragged.left,dragged.top]);
    await evaluate(`document.getElementById('next-step').remove()`);
    // A smaller window pulls the dialog back inside it, still below the header.
    await send('Emulation.setDeviceMetricsOverride',{width:520,height:600,mobile:false,deviceScaleFactor:1});
    await wait(evaluate,`(()=>{const r=${dialog}.getBoundingClientRect();return r.left>=16 && r.right<=innerWidth-16 && r.bottom<=innerHeight-16 && r.top>=${header}.getBoundingClientRect().bottom;})()`);
    // Stop from the header with a real pointer while the dialog is open. Idle, the header reads Ready again: the last
    // run's outcome is in Results.
    const pressed = await rect(stopButton);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:pressed.x,y:pressed.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:pressed.x,y:pressed.y,button:'left',clickCount:1});
    await wait(evaluate,`!document.querySelector('dialog[open]') && document.querySelector('#test-run-controls [role=status]')?.textContent==='Ready'`);
    await evaluate(`${resultTab('Results')}.click()`);
    // The approved Results rows: the Jobs row with the outcome on its stripe and pill, the report and saved files inside.
    const row=`document.querySelector('#test-results .item')`, trash=`${row}.querySelector('.ds-item-reveal')`;
    await wait(evaluate,`!!${row}`);
    assert.deepEqual(await evaluate(`[${row}.querySelector('.title').textContent,${row}.querySelector('.main .detail').textContent.split(' · ').slice(0,2).join(' · '),${row}.querySelector('.value .state').textContent,${row}.classList.contains('tone-neutral')]`),
      ['Open with Wi-Fi off','UI Kit · Headset','stopped',true]);
    assert.equal(await evaluate(`getComputedStyle(${trash}).opacity`),'0','Delete waits for the row to be hovered or focused');
    // The rule that shows it on hover shows it to a keyboard too, once focus is in the row.
    await evaluate(`${trash}.focus()`);
    await wait(evaluate,`getComputedStyle(${trash}).opacity==='1'`);
    await evaluate(`${row}.querySelector('summary').click()`);
    await wait(evaluate,`!!${row}.querySelector('pre.log')`);
    assert.equal(await evaluate(`${row}.querySelector('.body p').textContent`),'Stopped during preparation.');
    const report=JSON.parse(await evaluate(`${row}.querySelector('pre.log').textContent`));assert.equal(report.scope,'offline');assert.equal(report.outcome,'stopped');assert.deepEqual(report.completed,[]);
    assert.deepEqual(await evaluate(`Array.from(${row}.querySelectorAll('[aria-label="Saved files"] li'),li=>[li.querySelector('.ds-setup-label').textContent.endsWith('.txt')?'capture':li.querySelector('.ds-setup-label').textContent,li.querySelector('.state').textContent])`),
      [['report.json','Report'],['capture','Local only']]);
    // Delete asks first, in a dialog that keeps its dimming; Cancel keeps the result and Delete removes it.
    await evaluate(`${trash}.click()`);
    await wait(evaluate,`!!document.querySelector('dialog[aria-labelledby="test-delete-title"][open]')`);
    assert.equal(await evaluate(`document.querySelector('dialog[aria-labelledby="test-delete-title"]').matches(':modal')`),true);
    assert.match(await evaluate(`document.querySelector('dialog[aria-labelledby="test-delete-title"] .ds-dialog-description').textContent`),/^Open with Wi-Fi off · UI Kit · Headset · .+: its report and local logs will be permanently deleted\.$/);
    await evaluate(`${button('Cancel')}.click()`);
    await wait(evaluate,`!document.querySelector('dialog[aria-labelledby="test-delete-title"]') && document.querySelectorAll('#test-results .item').length===1`);
    await evaluate(`${trash}.click()`);
    await wait(evaluate,`!!document.querySelector('dialog[aria-labelledby="test-delete-title"][open]')`);
    await evaluate(`${button('Delete')}.click()`);
    await wait(evaluate,`!document.querySelector('#test-results .item') && document.querySelector('#test-results .empty-note')?.textContent==='Run this test to see its results.'`);
  });
});
