import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { backdropPixels } from './helpers/backdrop-pixels.ts';

test('Debug Test: choose a later part and stop it at its first step without launching the package', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS+90000}, async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'debug-test-ui'});
  const panel=createServer({repo:REPO,workspace,diagnosticsDir:path.join(workspace,'diagnostics'),port:await freePort(),debugTestPrerequisites:null});
  await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve));t.after(()=>panel.close());
  // No Quest on the cable, whatever this computer has plugged in.
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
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
    // Below is read to the end of the card's content: a narrow window's card column may stretch a card taller than it.
    const emptySpace = await evaluate(`(()=>{const n=document.querySelector('#test-results .empty-note'),card=n.closest('.card'),c=card.getBoundingClientRect(),s=getComputedStyle(card),r=n.getBoundingClientRect(),t=card.querySelector('.ds-tabs').getBoundingClientRect(),px=v=>Math.round(v*10)/10;return {above:px(r.top-t.bottom),below:px(n.closest('.card > .ds-stack').getBoundingClientRect().bottom+parseFloat(s.paddingBottom)-r.bottom),left:px(r.left-c.left-parseFloat(s.borderLeftWidth)),right:px(c.right-parseFloat(s.borderRightWidth)-r.right),side:parseFloat(s.paddingLeft)}})()`);
    assert.deepEqual(emptySpace, {above:emptySpace.side,below:emptySpace.side,left:emptySpace.side,right:emptySpace.side,side:emptySpace.side}, 'the empty Results note has the card\'s side padding above, below and at its sides');
    await evaluate(`${resultTab('Tests')}.click()`);
    await wait(evaluate,`!!${button('Open with Wi-Fi off')}`);
    // The captain's ask: the headset's state shows once, in Prerequisites, and refreshes the USB connection there as the
    // badge beside the Platform tabs did; the Platform field holds only the tabs.
    const questRow=`document.querySelector('[aria-label="Before Play"] [data-headset-status]')`;
    await wait(evaluate,`${questRow}?.textContent==='Disconnected'`);
    assert.deepEqual(await evaluate(`[document.querySelectorAll('[data-headset-status],[data-headset-runtime]').length,${questRow}.tagName,${questRow}.getAttribute('aria-label'),[...document.querySelector('[aria-label="Platform"]').parentElement.children].map(e=>e.getAttribute('aria-label'))]`),
      [1,'BUTTON','Disconnected. Refresh USB connection',['Platform']]);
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
    // Play waits for every Prerequisites read, then for a Quest, as in Apps: it starts once one answers over the cable.
    await wait(evaluate,`document.querySelector('#test-run-controls .ds-run-button').dataset.tooltip==='No Quest is connected over USB.'`);
    assert.deepEqual(await evaluate(`[document.querySelector('#test-run-controls .ds-run-button').disabled,document.querySelector('#test-run-controls .ds-run-button').dataset.tooltip]`),[true,'No Quest is connected over USB.']);
    panel.panel.headsetStatus = async () => ({ tools: true, quest: { name: 'Quest 3', transport: 'usb' }, reason: null, problem: false });
    await wait(evaluate,`${questRow}?.textContent==='Connected'`);
    await evaluate(`${button('Open with Wi-Fi off')}.click()`);
    assert.equal(await evaluate(`${button('Open with Wi-Fi off')}.getAttribute('aria-pressed')`),'true');
    assert.equal(await evaluate(`!!${button('All steps')}.querySelector('small')`),false,'All steps has no secondary description');
    assert.equal(await evaluate(`!!${button('Still serving after 3 minutes')}.querySelector('small')`),false,'Steps have no secondary description');
    const playPoint = await evaluate(`(()=>{const r=document.querySelector('#test-run-controls .ds-run-button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...playPoint});
    // The Tests run button says Start and Stop like the Apps run button; the selected test and step are on the page beside it.
    await wait(evaluate,`document.querySelector('[role=tooltip]')?.textContent==='Start'`);
    assert.equal(await evaluate(`document.querySelector('#test-run-controls .ds-run-button').getAttribute('aria-label')`),'Start');
    await evaluate(`document.querySelector('#test-run-controls .ds-run-button').click()`);
    await wait(evaluate,`!!document.querySelector('dialog[open]') && !!${button('Retry')}`);
    // No preparation page: the window names the first step, and lists nothing it builds or installs.
    assert.notEqual(await evaluate(`document.querySelector('dialog[open] strong.ds-dialog-title').textContent`),'Prepare test');
    assert.equal(await evaluate(`document.querySelectorAll('dialog [aria-label="Preparation progress"]').length`),0);
    // The captain's ask: "lets not have stop next button here". The dialog holds only the answers; Stop and Next step are
    // in the header's run control, Next disabled while the preparation question waits for its answer.
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('dialog[open] button:not(.ds-drag-handle):not(.ds-dialog-resize)'),b=>b.textContent)`),['Retry','Save failure']);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#test-run-controls .ds-run-control > .ds-run-button'),b=>[b.getAttribute('aria-label'),b.disabled,!!b.getClientRects().length])`),[['Stop',false,true],['Next step',true,true]]);
  });
  // Rejoining from a fresh browser has no prior user activation, so Chrome may send a non-cancelable close request.
  await withBrowser(async({navigate,evaluate,send})=>{
    const modal = 'dialog[aria-labelledby="test-run-title"]', header = `document.querySelector('header.ds-app-bar')`, stopButton = `document.querySelector('#test-run-controls .ds-run-button')`;
    type Box = {left:number;top:number;right:number;bottom:number;x:number;y:number};
    const rect = (el:string)=>evaluate(`(()=>{const r=${el}.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,x:r.x+r.width/2,y:r.y+r.height/2};})()`) as Promise<Box>;
    const dialog = `document.querySelector('${modal}')`;
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,mobile:false,deviceScaleFactor:1});
    await navigate(panel.url+'debug/#test',`!!document.querySelector('${modal}[open]') && !!${button('Retry')}`);
    // A keyboard reaches the answers: the dialog takes focus when it opens, as the modal one did.
    assert.equal(await evaluate(`!!document.activeElement?.closest('${modal}')`),true,'The test dialog holds focus when it opens');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.ok(await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>resolve(!!document.querySelector('${modal}[open]'))))`),'Escape must not dismiss a rejoined run');
    // The captain's asks: while a test runs the page is hidden and takes no clicks between the header, whose Stop,
    // capture and Running stay usable, and the status bar, and the header reads Stop and Running with no Pause. A modal
    // dialog would block the header too, so the dialog is not modal; it joins the top layer instead, above the page's
    // drawn scrollbars.
    assert.equal(await evaluate(`${dialog}.matches(':modal')`),false,'The test dialog must not be modal');
    assert.equal(await evaluate(`${dialog}.matches(':popover-open')`),true,'The test dialog is in the top layer');
    const opened = await rect(dialog), bar = await rect(header);
    assert.ok(opened.top >= bar.bottom,'The test dialog opens below the header, not over it');
    const stop = await rect(stopButton);
    assert.equal(await evaluate(`document.elementFromPoint(${stop.x},${stop.y})?.closest('.ds-run-button')===${stopButton}`),true,'The header Stop is on top and pressable during the test');
    const scrim = await evaluate(`(()=>{const b=getComputedStyle(${dialog},'::backdrop');return {top:parseFloat(b.top),bottom:innerHeight-parseFloat(b.bottom),statusBar:document.querySelector('footer.ds-status-bar').getBoundingClientRect().top};})()`) as {top:number;bottom:number;statusBar:number};
    assert.ok(Math.abs(scrim.top-bar.bottom)<1 && Math.abs(scrim.bottom-scrim.statusBar)<1,`The layer behind the test runs from the header's bottom edge to the status bar's top edge: ${JSON.stringify(scrim)}`);
    // The captain's ask: the page behind the test is hidden by an opaque layer, in the dark and the light theme, so nothing of
    // it shows through in what is drawn; wherever the dialog is dragged, below.
    const hidden = async()=>{for(const theme of ['dark','light']){await evaluate(`window.xrbTheme.set('${theme}');new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);const seen=await backdropPixels(evaluate,send,modal);assert.ok(seen.theme===theme && seen.sampled>100 && !seen.off.length,`Nothing of the page shows through the layer behind the test: ${JSON.stringify({...seen,off:seen.off.slice(0,8),offCount:seen.off.length})}`);}await evaluate(`window.xrbTheme.set('system')`);};
    await hidden();
    const search = await rect(`document.querySelector('[aria-label="Search cases"]')`);
    assert.deepEqual(await evaluate(`[!!${header}.closest('[inert]'),!!document.querySelector('[aria-label="Case catalog"]').closest('[inert]'),!!document.elementFromPoint(${search.x},${search.y})?.closest('[aria-label="Search cases"]')]`),[false,true,false],'The page below the header is inert while the test runs');
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:search.x,y:search.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:search.x,y:search.y,button:'left',clickCount:1});
    assert.equal(await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>resolve(!!document.querySelector('[aria-label="Case catalog"] input[type=search]'))))`),false,'A click on the hidden page does nothing');
    // The handle is the debug widgets' six-dot grip, centred on the dialog's top edge above the title, in the header band
    // that runs the dialog's full width on the page's darker surface and never selects text during a drag.
    const band = await evaluate(`(async()=>{const {iconSvg}=await import('/design-system/design-system.js');const d=${dialog},head=d.querySelector('.ds-dialog-header'),handle=head.querySelector(':scope > button.ds-icon-button.ds-drag-handle'),r=e=>e.getBoundingClientRect(),s=getComputedStyle(head);
      return {centre:Math.round(r(handle).x+r(handle).width/2-(r(d).x+r(d).width/2)),aboveTitle:r(handle).bottom<=r(d.querySelector('h3')).top,inBand:r(handle).top>=r(head).top,grip:handle.innerHTML===Object.assign(document.createElement('template'),{innerHTML:iconSvg('grip')}).innerHTML,label:handle.getAttribute('aria-label'),
        surface:s.backgroundColor===getComputedStyle(document.body).backgroundColor,select:s.userSelect,cursor:s.cursor,fullWidth:Math.round(r(head).width)===d.clientWidth};})()`);
    assert.deepEqual(band,{centre:0,aboveTitle:true,inBand:true,grip:true,label:'Move the test dialog; use arrow keys',surface:true,select:'none',cursor:'grab',fullWidth:true});
    assert.deepEqual(await evaluate(`[${stopButton}.getAttribute('aria-label'),document.querySelector('#test-run-controls [role=status]').textContent,Array.from(${header}.querySelectorAll('.ds-run-pause')).filter(b=>b.getClientRects().length).length]`),['Stop','Launching',0]);
    // The captain's ask for capture during a test: the shared capture slot sits in this control, between Stop and Next step
    // and the status.
    await wait(evaluate,`!!document.querySelector('#test-run-controls .ds-run-extension .shot-camera')`);
    assert.deepEqual(await evaluate(`(()=>{const parts=Array.from(document.querySelector('#test-run-controls .ds-run-control').children);return [parts[0]===${stopButton},parts[1].getAttribute('aria-label')==='Next step',parts.at(-1).matches('.ds-run-status'),parts.slice(2,-1).every(p=>p.matches('.ds-run-extension')),!!document.querySelector('#test-run-controls .shot-camera').getClientRects().length];})()`),[true,true,true,true,true]);
    // Dragged by its title, the dialog follows the pointer and keeps that place when its content changes.
    const title = await rect(`${dialog}.querySelector('h3')`), from = {x:Math.round(title.left+10),y:Math.round(title.y)};
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...from});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...from,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x-200,y:from.y+20,button:'left'});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:from.x-200,y:from.y+20,button:'left',clickCount:1});
    const dragged = await rect(dialog);
    assert.deepEqual([Math.round(dragged.left-opened.left),Math.round(dragged.top-opened.top)],[-200,20]);
    await hidden();
    // A next step that makes the dialog taller keeps it where it was put. Answering here would end this run: a retried
    // preparation that fails again fails the run. The dialog keeps a margin above the status bar.
    const room = (await rect(`document.querySelector('footer.ds-status-bar')`)).top - 16 - dragged.bottom;
    assert.ok(room >= 8, `room below the dragged dialog to grow into: ${room}`);
    await evaluate(`(async()=>{const next=document.createElement('div');next.id='next-step';next.textContent='A longer next step.';next.style.height='${Math.floor(room / 2)}px';${dialog}.append(next);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})()`);
    assert.deepEqual(await rect(dialog).then(r=>[r.left,r.top]),[dragged.left,dragged.top]);
    await evaluate(`document.getElementById('next-step').remove()`);
    // The handle moves it too. Dragged by the handle over the Cases list's drawn scrollbar, the dialog stays above the
    // bar wherever they overlap. The hidden page, its scrollbars included, ignores the pointer, so the bar is made live
    // while the points are sampled: the order they are drawn in is what this checks.
    const casesBar = `[...document.querySelectorAll('.ds-scrollbar-y')].find(b=>!b.hidden&&document.getElementById(b.getAttribute('aria-controls'))?.closest('[aria-label="Case catalog"]'))`;
    await wait(evaluate,`!!(${casesBar})`);
    const grip = await rect(`${dialog}.querySelector('.ds-drag-handle')`), barBox = await rect(casesBar), shift = Math.round(barBox.x - 40 - dragged.left);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:grip.x,y:grip.y});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:grip.x,y:grip.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:grip.x+shift,y:grip.y,button:'left'});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:grip.x+shift,y:grip.y,button:'left',clickCount:1});
    const overBar = await rect(dialog);
    assert.deepEqual([Math.round(overBar.left-dragged.left),Math.round(overBar.top-dragged.top)],[shift,0],'Dragged by its handle, the dialog follows the pointer');
    assert.equal(await evaluate(`(${casesBar}).inert`),true,'The Cases list\'s scrollbar is part of the hidden page');
    const hits = await evaluate(`(()=>{const bar=${casesBar},b=bar.getBoundingClientRect(),d=${dialog}.getBoundingClientRect(),x=(b.left+b.right)/2,hits=[];
      bar.inert=false;for(let y=Math.max(b.top,d.top)+4;y<=Math.min(b.bottom,d.bottom)-4;y+=8)hits.push(document.elementFromPoint(x,y)?.closest('dialog')===${dialog});bar.inert=true;return hits;})()`) as boolean[];
    assert.ok(hits.length > 4 && hits.every(Boolean),`The dialog, not the Cases scrollbar, lies under every point where they overlap: ${JSON.stringify(hits)}`);
    // Its arrow keys move it a margin's step.
    await evaluate(`${dialog}.querySelector('.ds-drag-handle').focus()`);
    for (const [key, code] of [['ArrowRight', 39], ['ArrowDown', 40]] as const) {
      await send('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
    }
    assert.deepEqual(await rect(dialog).then(r=>[Math.round(r.left-overBar.left),Math.round(r.top-overBar.top)]),[16,16],'The handle\'s arrow keys move the dialog');
    // A smaller window pulls the dialog back inside it, still below the header and above the status bar.
    await send('Emulation.setDeviceMetricsOverride',{width:520,height:600,mobile:false,deviceScaleFactor:1});
    await wait(evaluate,`(()=>{const r=${dialog}.getBoundingClientRect();return r.left>=16 && r.right<=innerWidth-16 && r.bottom<=document.querySelector('footer.ds-status-bar').getBoundingClientRect().top-16 && r.top>=${header}.getBoundingClientRect().bottom;})()`);
    // Too short for all of it, the dialog scrolls inside: its band stays at the top and its drawn bar runs below the band.
    // The window is made 80 px shorter than the dialog with its margins needs.
    const frame = `${dialog}.querySelector('.ds-dialog-frame')`;
    const needed = await evaluate(`Math.ceil(${frame}.scrollHeight+${header}.getBoundingClientRect().bottom+innerHeight-document.querySelector('footer.ds-status-bar').getBoundingClientRect().top+32)`) as number;
    await send('Emulation.setDeviceMetricsOverride',{width:520,height:needed-80,mobile:false,deviceScaleFactor:1});
    await wait(evaluate,`!!${dialog}.querySelector('.ds-scrollbar-y:not([hidden])')`);
    const inside = await evaluate(`(()=>{const d=${dialog},frame=${frame};frame.scrollTop=frame.scrollHeight;return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const r=e=>e.getBoundingClientRect(),head=r(d.querySelector('.ds-dialog-header')),bar=r(d.querySelector('.ds-scrollbar-y:not([hidden])'));
      resolve({scrolled:frame.scrollTop>0,bandAtTop:Math.abs(head.top-r(d).top)<=1,barBelowBand:bar.top>=head.bottom,barInDialog:bar.bottom<=r(d).bottom && bar && d.querySelector('.ds-scrollbar-y:not([hidden])').getAttribute('aria-controls')===frame.id});})));})()`);
    assert.deepEqual(inside,{scrolled:true,bandAtTop:true,barBelowBand:true,barInDialog:true},'A dialog too tall for the window scrolls under its band');
    // Stop from the header with a real pointer while the dialog is open. Idle, the header reads Ready again: the last
    // run's outcome is in Results.
    const pressed = await rect(stopButton);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:pressed.x,y:pressed.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:pressed.x,y:pressed.y,button:'left',clickCount:1});
    await wait(evaluate,`!document.querySelector('dialog[open]') && document.querySelector('#test-run-controls [role=status]')?.textContent==='Ready'`);
    assert.equal(await evaluate(`document.querySelectorAll('[inert]').length`),0,'The page takes clicks again once the test ends');
    await evaluate(`${resultTab('Results')}.click()`);
    // The approved Results rows: the Jobs row with the outcome on its stripe and pill, the report and saved files inside.
    const row=`document.querySelector('#test-results .item')`, trash=`${row}.querySelector('[aria-label^="Delete result "]')`, rowCopy=`${row}.querySelector('[aria-label^="Copy output of result "]')`;
    await wait(evaluate,`!!${row}`);
    assert.deepEqual(await evaluate(`[${row}.querySelector('.title').textContent,${row}.querySelector('.main .detail').textContent.split(' · ').slice(0,2).join(' · '),${row}.querySelector('.value .state').textContent,${row}.classList.contains('tone-neutral')]`),
      ['Open with Wi-Fi off','UI Kit · Headset','Stopped',true]);
    assert.equal(await evaluate(`getComputedStyle(${trash}).opacity`),'0','Delete waits for the row to be hovered or focused');
    // The closed row's Copy sits left of Delete and puts the whole Output on the clipboard as text.
    assert.deepEqual(await evaluate(`[...${row}.querySelector('.value').children].map(e=>e.getAttribute('aria-label')?.replace(/ of result .*| result .*/,'') ?? e.className)`),['Copy output','Delete','state neutral']);
    assert.deepEqual(await evaluate(`[${rowCopy}.dataset.tooltip,${rowCopy}.disabled,getComputedStyle(${rowCopy}).opacity]`),['Copy output',false,'0']);
    await send('Browser.grantPermissions',{permissions:['clipboardReadWrite','clipboardSanitizedWrite'],origin:new URL(panel.url).origin});
    await evaluate(`${rowCopy}.click()`);
    await wait(evaluate,`!!${row}.querySelector('.ds-copy-pill.is-shown')`);
    const copied = (await evaluate(`navigator.clipboard.readText()`) as string).replace(/\r\n/g,'\n');
    assert.match(copied,/^===== pc-check-headset-package-[^\n]*\.txt =====\n/);
    assert.ok(copied.includes('\n===== report.json =====\n'),'the report is in the same text');
    // The rule that shows it on hover shows it to a keyboard too, once focus is in the row.
    await evaluate(`${trash}.focus()`);
    await wait(evaluate,`getComputedStyle(${trash}).opacity==='1'`);
    await evaluate(`${row}.querySelector('summary').click()`);
    await wait(evaluate,`!!${row}.querySelector('pre.log')`);
    assert.equal(await evaluate(`${row}.querySelector('summary').firstChild.textContent`),'Output');
    // Open, the row's own Copy hides and only the one inside the log block shows; it copies the same text.
    assert.equal(await evaluate(`!!${row}.querySelector('.value [aria-label^="Copy output of result "]')`),false);
    assert.equal(await evaluate(`${row}.querySelectorAll('[aria-label="Copy output"]').length`),1);
    assert.equal((await evaluate(`${row}.querySelector('pre.log').textContent`) as string).replace(/\r\n/g,'\n'),copied);
    await evaluate(`navigator.clipboard.writeText('')`);
    await evaluate(`${row}.querySelector('[aria-label="Copy output"]').click()`);
    await wait(evaluate,`${row}.querySelector('.ds-copy-pill.is-shown')!==null`);
    assert.equal((await evaluate(`navigator.clipboard.readText()`) as string).replace(/\r\n/g,'\n'),copied);
    // No ZIP and no file list: the last line is the run's folder with the icon that opens it.
    const runId = await evaluate(`${row}.dataset.run`) as string;
    assert.equal(await evaluate(`!!${row}.querySelector('[aria-label="Saved files"]')`),false);
    assert.deepEqual(await evaluate(`Array.from(${row}.querySelectorAll('[aria-label="Run folder"] li'), li => [li.querySelector('.ds-setup-label').textContent, [...li.querySelectorAll('button')].map(button => button.getAttribute('aria-label'))])`),[[runId,[`Open folder ${runId}`]]]);
    // Delete asks first, in a dialog that keeps its dimming; Cancel keeps the result and Delete removes it.
    await evaluate(`${trash}.click()`);
    await wait(evaluate,`!!document.querySelector('dialog[aria-labelledby="test-delete-title"][open]')`);
    assert.equal(await evaluate(`document.querySelector('dialog[aria-labelledby="test-delete-title"]').matches(':modal')`),true);
    assert.match(await evaluate(`document.querySelector('dialog[aria-labelledby="test-delete-title"] .ds-dialog-description').textContent`),/^All logs will be permanently deleted\.$/);
    await evaluate(`${button('Cancel')}.click()`);
    await wait(evaluate,`!document.querySelector('dialog[aria-labelledby="test-delete-title"]') && document.querySelectorAll('#test-results [data-run]').length===1`);
    await evaluate(`${trash}.click()`);
    await wait(evaluate,`!!document.querySelector('dialog[aria-labelledby="test-delete-title"][open]')`);
    await evaluate(`${button('Delete')}.click()`);
    await wait(evaluate,`!document.querySelector('#test-results .item') && document.querySelector('#test-results .empty-note')?.textContent==='Run this test to see its results.'`);
  });
});
