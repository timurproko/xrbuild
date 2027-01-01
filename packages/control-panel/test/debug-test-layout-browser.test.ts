import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function panel(t: any) {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-tests-workspace' });
  const server = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  return server;
}
// The fixture's navigate waits for a new document, which a URL differing only in its fragment never loads: each visit
// to the Tests workspace names itself in the query.
let visits = 0;
const testsPage = (server: { url: string }) => `${server.url}debug/?visit=${++visits}#test`;
const until = async (evaluate: (expression: string) => Promise<unknown>, expression: string) => {
  for (const end = Date.now() + 20000; Date.now() < end;) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(expression);
};
// The requested compact checklist must stay put when the right-hand status changes.
test('Prerequisites has equal centered rows and even outer gaps at both supported widths', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  server.panel.headsetStatus = async () => ({ tools:true, quest:null, reason:'No Quest is connected over USB.', problem:false });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');` });
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      // The Prerequisites rows arrive with their own read, after the Quest's status.
      await navigate(testsPage(server), `document.querySelector('[aria-label="Before Play"] [data-headset-status]')?.textContent==='Disconnected' && !!document.querySelector('[aria-label="Before Play"] [data-prerequisite="platform-tools"]')`);
      const geometry = await evaluate(`(() => {
        const list = document.querySelector('[aria-label="Before Play"]'), card = list.parentElement, rows = [...list.children];
        const r = e => e.getBoundingClientRect(), center = e => (r(e).top+r(e).bottom)/2;
        const read = () => ({ heights:rows.map(e => r(e).height), tops:rows.map(e => r(e).top),
          gaps:[r(rows[0]).top-r(card.querySelector('h2').parentElement).bottom,r(card).bottom-card.clientTop-r(rows.at(-1)).bottom],
          offsets:rows.flatMap(row=>[...row.children].map(child=>Math.abs(center(child)-center(row)))) });
        const status = list.querySelector('[data-headset-status]'), row = status.parentElement;
        const before = read(); status.remove(); const absent = read(); row.append(status);
        status.textContent = 'Asleep'; const changed = read();
        return { before, absent, changed, footer:!!card.querySelector(':scope > p') };
      })()`) as { before:{heights:number[];tops:number[];gaps:number[];offsets:number[]}; absent:{heights:number[];tops:number[]}; changed:{heights:number[];tops:number[]}; footer:boolean };
      const { before, absent, changed, footer } = geometry;
      assert.equal(footer,false,`${width}px: no footer after the checklist`);
      // Android platform-tools from the test's Prerequisites, then the page's own needs with a state.
      assert.equal(before.heights.length,3,JSON.stringify(await evaluate(`[...document.querySelector('[aria-label="Before Play"]').children].map(row=>row.textContent)`)));
      assert.equal(new Set(before.heights).size,1,`${width}px row heights: ${before.heights}`);
      assert.ok(Math.abs(before.gaps[0]-before.gaps[1])<=1,`${width}px gaps: ${before.gaps}`);
      assert.ok(before.offsets.every(offset=>offset<=1),`${width}px center offsets: ${before.offsets}`);
      for (const state of [absent,changed]) {
        assert.deepEqual(state.heights,before.heights);
        assert.deepEqual(state.tops,before.tops);
      }
      t.diagnostic(`${width}px Prerequisites: rows ${before.heights.join(', ')}px; outside gaps ${before.gaps.join(', ')}px`);
    }
  });
});

// The Cases list can hide the selected test under its pinned group heading when the workspace returns.
test('Cases reveals the selected first and lower tests on entry without following manual scroll', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:900,mobile:false,deviceScaleFactor:1});
    const list = `document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list')`;
    const selected = `${list}.querySelector('[aria-current="true"]')`, fold = `${selected}.closest('section').querySelector('.ds-sidebar-list-fold')`;
    const visible = `(() => { const l=${list}, item=${selected}, r=item.getBoundingClientRect(), box=l.getBoundingClientRect(), group=item.closest('section').querySelector('h2').getBoundingClientRect();
      return r.height>0 && r.top>=Math.max(group.bottom,box.top)-1 && r.bottom<=box.top+l.clientHeight+1; })()`;
    await navigate(testsPage(server),`!!${list}`);
    for (const id of ['inputs','webxr-hands']) {
      await evaluate(`Array.from(${list}.querySelectorAll('button')).find(b=>b.querySelector('code')?.textContent===${JSON.stringify(id)}).click()`);
      await evaluate(`${fold}.click()`);
      await navigate(testsPage(server),`!!${selected}`);
      await until(evaluate,visible);
      assert.equal(await evaluate(`${selected}.querySelector('code').textContent`),id);
      assert.equal(await evaluate(`${fold}.getAttribute('aria-expanded')`),'true');
      const point = await evaluate(`(() => { const b=${list}.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}; })()`);
      await send('Input.dispatchMouseEvent',{ type:'mouseWheel', ...point, deltaX:0, deltaY:id==='inputs'?250:-250 });
      await until(evaluate,`!${visible}`);
      await evaluate(`window.dispatchEvent(new Event('debug-test-changed'))`);
      assert.equal(await evaluate(visible),false,'a panel refresh must not follow the selection after manual scroll');
    }
  });
});

test('Tests shares Prerequisites row height and gaps and clears dividers beside highlights', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');`});
    for (const width of [1440,390]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,mobile:false,deviceScaleFactor:1});
      await send('Input.dispatchMouseEvent',{ type:'mouseMoved',x:0,y:0 });
      await navigate(testsPage(server),`!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
      await evaluate(`[...document.querySelectorAll('.ds-sidebar-list-item')].find(e=>e.querySelector('code').textContent==='pointer-input').click()`);
      const selector = `document.querySelector('[aria-label="Test steps"]')`;
      const ready = `${selector}?.querySelector('button[aria-label="Live Pointer"]')`;
      await until(evaluate,`!!${ready}`);
      // The Prerequisites rows arrive with their own read.
      await until(evaluate,`document.querySelector('[aria-label="Before Play"]')?.children.length>1`);
      const layout = () => evaluate(`(() => {
        const box=e=>e.getBoundingClientRect(), tests=${selector}, needs=document.querySelector('[aria-label="Before Play"]');
        const read=(list,heading)=>{
          const rows=[...list.children], card=list.closest('.card'), style=getComputedStyle(card);
          return {heights:rows.map(row=>box(row).height), gaps:[box(rows[0]).top-box(heading).bottom,box(card).bottom-parseFloat(style.borderBottomWidth)-box(rows.at(-1)).bottom],
            lines:rows.map(row=>getComputedStyle(row).borderBottomColor), fits:box(list).left>=0&&box(list).right<=innerWidth};
        };
        return {tests:read(tests,tests.closest('.card').querySelector('[role=tablist]')), needs:read(needs,needs.parentElement.querySelector('.ds-card-heading'))};
      })()`) as Promise<{tests:{heights:number[];gaps:number[];lines:string[];fits:boolean};needs:{heights:number[];gaps:number[];lines:string[]}}>;
      const idle=await layout(), line=idle.needs.lines[0], clear=idle.needs.lines.at(-1);
      assert.deepEqual(idle.tests.lines,[clear,line,line,clear],'only ordinary adjacent rows have a divider');
      assert.ok(idle.tests.fits);
      assert.ok(idle.tests.heights.every(height=>height===idle.needs.heights[0]),JSON.stringify(idle));
      // Its top follows Results' placement, so a row's badge keeps its place between the tabs (debug-tests-badge-place).
      assert.equal(idle.tests.gaps[1],idle.needs.gaps[1]);
      await evaluate(`${ready}.click()`);
      // A step of its own is a new selection, whose rows arrive with their own read.
      await until(evaluate,`document.querySelector('[aria-label="Before Play"]')?.children.length>1`);
      const middle=await layout();
      assert.deepEqual(middle.tests.lines,[line,clear,clear,clear],'neither boundary of the selected middle step has a divider');
      assert.deepEqual(middle.tests.heights,idle.tests.heights);
      const point = await evaluate(`(() => {const e=${selector}.querySelector('button');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
      await until(evaluate,`${selector}.querySelector('button').matches(':hover')`);
      const hover=await layout();
      assert.deepEqual(hover.tests.lines,[clear,clear,clear,clear]);
      assert.deepEqual(hover.tests.heights,idle.tests.heights);
      t.diagnostic(`${width}px Tests: rows ${idle.tests.heights.join(', ')}px; outside gaps ${idle.tests.gaps.join(', ')}px`);
    }
  });
});

test('Debug Tests dialog says what broke on its status line and what to do in a warning block, for a package conflict and an unknown error', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS+60000}, async t=>{
  const server=await panel(t);
  await withBrowser(async({navigate,evaluate})=>{
    for (const [state,what,fix] of [['conflict','The workspace packages are out of date','Choose Rebuild, then start again.'],['unknown','The test could not continue','See the log for details.']]) {
      await navigate(`${server.url}gallery/fixtures/dialogs.html?state=test-${state}`,`document.documentElement.dataset.fixtureReady==='true' && !!document.querySelector('dialog[open] .ds-dialog-instruction')`);
      assert.equal(await evaluate(`document.querySelector('dialog[open] .ds-dialog-instruction').textContent`),what);
      assert.equal(await evaluate(`document.querySelector('dialog[open] .item.tone-warn')?.textContent.trim()`),fix);
    }
  });
});


// The captain's "All test align on left label with other labels on right", then "for test modal show running main label
// instead of this label with dot show dot on top right corner": under the title, the step line (the count alone) starts where
// the title's text starts, and the running state is the dot on the window's top-right corner, in the warning colour when the
// run is blocked or waits for the person, in every status and a wide and narrow window.
test('Debug Tests puts the step line under the title and the running dot on the window\'s corner', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS+60000}, async t=>{
  const server=await panel(t);
  await withBrowser(async({navigate,evaluate,send})=>{
    const cases=[['conflict','1 of 3','Blocked'],['question','2 of 3','Waiting for you'],['working','5 of 5','Running']] as const;
    for (const width of [900,360]) for (const [state,text,name] of cases) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,mobile:false,deviceScaleFactor:1});
      await navigate(`${server.url}gallery/fixtures/dialogs.html?state=test-${state}`,`document.documentElement.dataset.fixtureReady==='true' && !!document.querySelector('dialog[open] .ds-dialog-header .run-dot')`);
      const layout=await evaluate(`(()=>{const dialog=document.querySelector('dialog[open]'), header=dialog.querySelector('.ds-dialog-header'), label=dialog.querySelector('.ds-test-line .muted'), dot=header.querySelector('.run-dot');
        const a=label.getBoundingClientRect(), d=dot.getBoundingClientRect(), title=dialog.querySelector('.ds-dialog-title').getBoundingClientRect(), frame=dialog.getBoundingClientRect();
        return {text:label.textContent, left:a.left-title.left, badges:header.querySelectorAll('.state').length, name:dot.getAttribute('aria-label'),
          top:d.top-frame.top-dialog.clientTop, right:frame.left+dialog.clientLeft+dialog.clientWidth-d.right, clear:d.left>=a.right||d.bottom<=a.top};})()`) as {text:string;left:number;badges:number;name:string;top:number;right:number;clear:boolean};
      const what=`${state} at ${width} px`;
      assert.deepEqual([layout.text,layout.badges,layout.name],[text,0,name],`${what}: the count alone, no badge in the header, and the dot named ${name}`);
      assert.ok(Math.abs(layout.left)<=0.5,`${what}: the step line starts under the title's text (${layout.left})`);
      assert.ok(Math.abs(layout.top-8)<=0.5&&Math.abs(layout.right-10)<=0.5,`${what}: the dot sits on the window's top-right corner (${layout.top}, ${layout.right})`);
      assert.ok(layout.clear,`${what}: the dot clears the step line`);
    }
  });
});
