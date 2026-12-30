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
    await navigate(panel.url+'debug/#test',`!!document.querySelector('[aria-label="Test catalog"]')`);
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:false,deviceScaleFactor:1});
    const catalogSize = await evaluate(`(() => {
      const catalog = document.querySelector('[aria-label="Test catalog"]'), list = catalog.querySelector('.ds-sidebar-list');
      const cards = [catalog, ...document.querySelectorAll('#debug-test-workspace .ds-card-stack > .card')];
      return {height:list.getBoundingClientRect().height, contentHeight:list.scrollHeight, paddings:cards.map(card=>getComputedStyle(card).padding)};
    })()`);
    // The approved narrow prototype caps the scrolling list, not the card that also holds its search controls.
    assert.equal(catalogSize.height,138);
    assert.ok(catalogSize.contentHeight > catalogSize.height);
    assert.deepEqual([...new Set(catalogSize.paddings)],['12px']);
    await evaluate(`document.querySelector('[aria-label="Search tests"]').click()`);
    await wait(evaluate,`document.activeElement?.type==='search'`);
    await send('Input.insertText',{text:'headset-package'});
    await wait(evaluate,`document.querySelectorAll('[aria-label="Test catalog"] .ds-sidebar-list-item').length===1`);
    await evaluate(`document.querySelector('.ds-sidebar-list-item').click()`);
    await evaluate(`${resultTab('Results')}.click()`);await wait(evaluate,`!!document.querySelector('#test-results .empty-note')`);assert.equal(await evaluate(`document.querySelector('#test-results .empty-note').textContent`),'Run this test to see its history.');
    await evaluate(`${resultTab('Tests')}.click()`);
    await wait(evaluate,`!!${button('Open with Wi-Fi off')}`);
    const layout = await evaluate(`(() => {
      const rect = el => el.getBoundingClientRect();
      const catalog = rect(document.querySelector('[aria-label="Test catalog"]'));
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
    const modal = 'dialog[aria-labelledby="test-run-title"]';
    await navigate(panel.url+'debug/#test',`!!document.querySelector('${modal}:modal') && !!${button('Retry preparation')}`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.ok(await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>resolve(!!document.querySelector('${modal}:modal'))))`),'Escape must not dismiss a rejoined run');
    await evaluate(`document.querySelector('dialog .ds-dialog-corner-actions button').click()`);
    await wait(evaluate,`!document.querySelector('dialog[open]') && !!document.querySelector('#test-run-controls [role=status]') && document.querySelector('#test-run-controls [role=status]').textContent==='Done'`);
    await evaluate(`${resultTab('Results')}.click()`);
    const historyRow=`document.querySelector('#test-results button[aria-expanded="false"]')`;
    await wait(evaluate,`!!${historyRow}`);
    assert.match(await evaluate(`${historyRow}.textContent`),/Open with Wi-Fi offUI Kit · HeadsetDone/);
    await evaluate(`${historyRow}.click()`);
    await wait(evaluate,`!!document.querySelector('[aria-label="Expand report.json"]')`);
    await evaluate(`document.querySelector('[aria-label="Expand report.json"]').click()`);
    await wait(evaluate,`!!document.querySelector('#test-results pre')`);
    const report=JSON.parse(await evaluate(`document.querySelector('#test-results pre').textContent`));assert.equal(report.scope,'offline');assert.equal(report.outcome,'stopped');assert.deepEqual(report.completed,[]);
  });
});
