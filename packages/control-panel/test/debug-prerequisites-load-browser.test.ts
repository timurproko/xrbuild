import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The folded Prerequisites header shows one count, the true one: with the Quest's read held back, it reads Refreshing until
// every row is read, never a count of the rows read so far. Loaded again, it draws that count at once from the last load,
// and Play still waits for the new read.
test('Prerequisites: a slow read shows Refreshing, then the one true count; a reload draws the last count and Play waits for the read', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS+90000}, async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'debug-prerequisites-load'});
  const panel=createServer({repo:REPO,workspace,diagnosticsDir:path.join(workspace,'diagnostics'),port:await freePort()});
  await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve));t.after(()=>panel.close());
  const HELD_MS=1500;
  panel.panel.headsetStatus = async () => { await sleep(HELD_MS); return { tools: true, quest: { name: 'Quest 3', transport: 'usb', serial: 'Q1', state: 'device' }, reason: null, problem: false } as never; };
  const wait=async(evaluate:(expression:string)=>Promise<unknown>,expression:string)=>{for(const end=Date.now()+20000;Date.now()<end;){if(await evaluate(expression))return;await sleep(50);}assert.fail(expression);};
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.protocol==='http:'){localStorage.setItem('panel.selected','bundled:ui-kit');localStorage.setItem('debug.tests.platform','headset');localStorage.setItem('debug.tests.prerequisitesCollapsed','1');sessionStorage.setItem('debug.tests.case','inputs');
      window.__seen=[];const note=()=>{const el=document.querySelector('[data-prerequisite-summary]');if(!el)return;const text=Array.from(el.children,c=>c.textContent).join(' | ');
        const start=document.querySelector('#test-run-controls [aria-label="Start"]');const last=window.__seen[window.__seen.length-1];const entry=[text,!!start&&!start.disabled];
        if(!last||last[0]!==entry[0]||last[1]!==entry[1])window.__seen.push(entry);};
      new MutationObserver(note).observe(document,{subtree:true,childList:true,characterData:true,attributes:true});}`});
    const settle=async()=>{
      await wait(evaluate,`(window.__seen||[]).some(([text])=>/ of /.test(text))`);
      await sleep(HELD_MS+1000);
      return await evaluate(`window.__seen`) as [string,boolean][];
    };
    await navigate(panel.url+'debug/?load=1#test',`!!document.querySelector('[aria-label="Case catalog"]')`);
    const first=await settle(), counts=[...new Set(first.map(([text])=>text).filter(text=>/ of /.test(text)))];
    assert.equal(first[0][0],'Refreshing','nothing is known on the first load');
    assert.equal(counts.length,1,`one count, the true one: ${JSON.stringify(first)}`);
    assert.ok(first.every(([text,playable])=>!(text==='Refreshing' && playable)),'Play waits while the rows are read');
    await navigate(panel.url+'debug/?load=2#test',`!!document.querySelector('[aria-label="Case catalog"]')`);
    const again=await settle();
    assert.equal(again[0][0],counts[0],`the last count shows at once: ${JSON.stringify(again)}`);
    assert.equal(again[0][1],false,'a remembered count never lets Play start before the new read');
    assert.deepEqual([...new Set(again.map(([text])=>text))],[counts[0]],'the same result does not move the header');
  });
});
