import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Apps, Hands and shared active-app headers keep Ready and identical status/button geometry', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(parent, 'header-layout-'));
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  // Inert runner-state fixture, not a native app or provider: the shared header consumes this HTTP state.
  const original = server.panel.runner.state.bind(server.panel.runner); let active = false;
  server.panel.runner.state = () => active ? { ...original(), phase: 'running', projectId: 'example', startedMs: 1 } : original();
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string) => { for (let i=0;i<200;i++) { if (await evaluate(js)) return; await sleep(40); } assert.fail(js); };
    for (const [page, selector] of [['/', '#run-dock .xrb-run-control'], ['/hands/', '.hands-header-run'], ['/settings/', '[data-app-run-header]']]) {
      active = page === '/settings/';
      await navigate(new URL(page, server.url).href, '!!document.xrbConsole');
      if (page === '/') {
        await until(`!!document.querySelector('#projects button[data-id="bundled:launcher"]')`);
        await evaluate(`document.querySelector('#projects button[data-id="bundled:launcher"]').click()`);
      }
      await until(`(()=>{const h=document.querySelector(${JSON.stringify(selector)});return h&&!h.hidden&&h.getBoundingClientRect().width>0&&!!h.querySelector('.recorder-record')})()`);
      if (!active) {
        assert.deepEqual(await evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(selector)}).querySelector('.xrb-run-status');return [s.textContent,s.hidden,getComputedStyle(s).visibility]})()`), ['Ready', false, 'visible']);
      }
      if (active) assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).querySelector('.xrb-run-status').dataset.tooltip`), 'Running · example', 'existing active-app detail is preserved');
      const states = await evaluate(`(async()=>{
        const {setHeaderRunStatus:setRunStatus}=await import('/run-status.js');
        const host=document.querySelector(${JSON.stringify(selector)}),chip=host.querySelector('.xrb-run-status');
        const result=[];
        for(const label of ['Ready','Starting','Running','Paused','Recording','Saving','Stopping','Stopped','Failed','Busy','Cleanup','']){
          setRunStatus(chip,label);await Promise.resolve();await Promise.resolve();
          const slot=chip.getBoundingClientRect(),pill=host.getBoundingClientRect(),header=host.closest('header').getBoundingClientRect();
          const range=document.createRange();range.selectNodeContents(chip);const width=range.getBoundingClientRect().width;
          const css=getComputedStyle(chip),round=v=>Math.round(v*100)/100;
          result.push({label,text:chip.textContent,hidden:chip.hidden,visibility:css.visibility,tooltip:chip.getAttribute('data-tooltip'),native:chip.getAttribute('title'),cached:chip.getAttribute('data-xrb-tooltip-title'),suppressed:chip.hasAttribute('data-no-tooltip'),slot:round(slot.width),buttons:[...host.querySelectorAll('button.xrb-run-button')].map(b=>{const r=b.getBoundingClientRect();return [round(r.x),round(r.width)]}),center:Math.abs(pill.x+pill.width/2-header.x-header.width/2),fits:width<=slot.width-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)+1});
        }
        return result;
      })()`);
      assert.equal(states[0].buttons.length, 3, `${page}: Start/Stop, Pause, Record`);
      assert.ok(states[0].slot > 0);
      for (const state of states) {
        assert.equal(state.text, state.label || 'Ready', `${page}: caption`);
        assert.equal(state.hidden, false); assert.equal(state.visibility, 'visible');
        assert.equal(state.tooltip, null, `${page}: ${state.label} has no duplicate tooltip`);
        assert.equal(state.native, null); assert.equal(state.cached, null); assert.equal(state.suppressed, true);
        assert.equal(state.slot, states[0].slot, `${page}: fixed status width for ${state.label}`);
        assert.deepEqual(state.buttons, states[0].buttons, `${page}: buttons do not move for ${state.label}`);
        assert.ok(state.center < 1, `${page}: pill stays centered`); assert.equal(state.fits, true, `${page}: ${state.label} fits`);
      }
      assert.deepEqual(await evaluate(`(async()=>{
        const {setHeaderRunStatus}=await import('/run-status.js');const chip=document.querySelector(${JSON.stringify(selector)}).querySelector('.xrb-run-status');
        setHeaderRunStatus(chip,'Running','Other active source');await Promise.resolve();await Promise.resolve();const detail=chip.dataset.tooltip;
        const long='A status caption longer than the reserved slot';setHeaderRunStatus(chip,long);await Promise.resolve();await Promise.resolve();const truncated=chip.scrollWidth>chip.clientWidth+1&&chip.dataset.tooltip===long&&!chip.hasAttribute('data-no-tooltip');
        chip.title='Ready';chip.dataset.xrbTooltipTitle='Ready';setHeaderRunStatus(chip,'Ready');await Promise.resolve();await Promise.resolve();
        return [detail,truncated,chip.getAttribute('title'),chip.getAttribute('data-xrb-tooltip-title'),chip.getAttribute('data-tooltip'),chip.hasAttribute('data-no-tooltip')];
      })()`), ['Running · Other active source', true, null, null, null, true], `${page}: useful detail/truncation survives; stale duplicate cache is removed`);
      const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).querySelector('.xrb-run-status').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await sleep(350);
      assert.equal(await evaluate('Array.from(document.querySelectorAll(".xrb-tooltip")).some(t=>t.textContent==="Ready")'), false, `${page}: hovering produces no Ready tooltip`);
    }
  });
});
