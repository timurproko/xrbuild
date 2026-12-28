import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Apps, Hands, Debug and shared active-app headers reserve exactly one caption width without shifts', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'header-layout' });
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  // Inert runner-state fixture, not a native app or provider: the shared header consumes this HTTP state.
  const original = server.panel.runner.state.bind(server.panel.runner); let active = false;
  server.panel.runner.state = () => active ? { ...original(), phase: 'running', projectId: 'example', startedMs: 1 } : original();
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string) => { for (let i=0;i<200;i++) { if (await evaluate(js)) return; await sleep(40); } assert.fail(js); };
    await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 900, deviceScaleFactor: 1, mobile: false });
    let sharedWidth: number | undefined;
    for (const [page, selector] of [['/', '#run-dock .ds-run-control'], ['/hands/', '.hands-header-run'], ['/debug/', '.debug-header-run'], ['/settings/', '[data-app-run-header]']]) {
      const debug = page === '/debug/';
      active = page === '/settings/';
      await navigate(new URL(page, server.url).href, '!!document.xrbConsole');
      if (page === '/') {
        await until(`!!document.querySelector('#projects button[data-id="bundled:launcher"]')`);
        await evaluate(`document.querySelector('#projects button[data-id="bundled:launcher"]').click()`);
      }
      await until(`(()=>{const h=document.querySelector(${JSON.stringify(selector)});return h&&!h.hidden&&h.getBoundingClientRect().width>0&&(${debug}||!!h.querySelector('.recorder-record'))})()`);
      if (!active && !debug) {
        assert.deepEqual(await evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(selector)}).querySelector('.ds-run-status');return [s.textContent,s.hidden,getComputedStyle(s).visibility]})()`), ['Ready', false, 'visible']);
      }
      if (active) assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).querySelector('.ds-run-status').dataset.tooltip`), 'Running · example', 'existing active-app detail is preserved');
      const states = await evaluate(`(async()=>{
        const {setHeaderRunStatus:setRunStatus}=await import('/features/shell/run-status.js');
        const host=document.querySelector(${JSON.stringify(selector)}),chip=host.querySelector('.ds-run-status');
        const result=[];
        await document.fonts.ready;
        if (${debug}) chip.hidden = true;
        const initialWidth=chip.getBoundingClientRect().width;
        chip.hidden=false;
        for(const label of ['Ready','Starting','Launching','Waiting','Running','No hands','Dropped','Paused','Stalled','Stopping','Stopped','Failed','Cleanup','Busy','Installing','Preparing','Compiling','Plugins','Building','Queued','Recording','Saving','']){
          setRunStatus(chip,label);await Promise.resolve();await Promise.resolve();
          const slot=chip.getBoundingClientRect(),pill=host.getBoundingClientRect(),header=host.closest('header').getBoundingClientRect();
          // Measure the text, not the grid item that stretches across the reserved column.
          const caption=chip.querySelector('.ds-run-status-text')??chip,range=document.createRange();range.selectNodeContents(caption);
          const text=range.getBoundingClientRect(),width=text.width,css=getComputedStyle(chip),round=v=>Math.round(v*100)/100;
          const sideSpace=parseFloat(css.getPropertyValue('--ds-space-10'));
          result.push({label,text:chip.textContent,hidden:chip.hidden,visibility:css.visibility,tooltip:chip.getAttribute('data-tooltip'),native:chip.getAttribute('title'),cached:chip.getAttribute('data-ds-tooltip-title'),suppressed:chip.hasAttribute('data-no-tooltip'),slot:round(slot.width),buttons:[...host.querySelectorAll('button.ds-run-button')].map(b=>{const r=b.getBoundingClientRect();return [round(r.x),round(r.width)]}),center:Math.abs(pill.x+pill.width/2-header.x-header.width/2),gaps:[text.left-slot.left,slot.right-text.right],fits:caption.scrollWidth<=caption.clientWidth+1&&getComputedStyle(caption).textOverflow!=='ellipsis',width,sideSpace,padding:[parseFloat(css.paddingLeft),parseFloat(css.paddingRight)],initialWidth:round(initialWidth)});
        }
        return result;
      })()`);
      assert.equal(states[0].buttons.length, debug ? 2 : 4, `${page}: Start/Stop, Pause, Record where supported, and the Screenshots camera`);
      const longest = states.reduce((a: { width: number }, b: { width: number }) => a.width > b.width ? a : b);
      assert.ok(Math.abs(states[0].slot - (longest.width + 2 * states[0].sideSpace)) < .1, `${page}: widest caption with the former Stopped inset on both sides`);
      sharedWidth ??= states[0].slot;
      assert.equal(states[0].slot, sharedWidth, `${page}: every page reserves the same width`);
      assert.equal(states[0].slot, states[0].initialWidth, `${page}: the initial state reserves the same width`);
      for (const state of states) {
        assert.equal(state.text, state.label || 'Ready', `${page}: caption`);
        assert.equal(state.hidden, false); assert.equal(state.visibility, 'visible');
        assert.equal(state.tooltip, null, `${page}: ${state.label} has no duplicate tooltip`);
        assert.equal(state.native, null); assert.equal(state.cached, null); assert.equal(state.suppressed, true);
        assert.equal(state.slot, states[0].slot, `${page}: fixed status width for ${state.label}`);
        assert.deepEqual(state.padding, [state.sideSpace, state.sideSpace]);
        assert.ok(Math.abs(state.gaps[0]-state.gaps[1])<1 && Math.min(...state.gaps)>=state.sideSpace-1, `${page}: ${state.label} is centered with room on both sides`);
        assert.deepEqual(state.buttons, states[0].buttons, `${page}: buttons do not move for ${state.label}`);
        assert.ok(state.center < 1, `${page}: pill stays centered`); assert.equal(state.fits, true, `${page}: ${state.label} fits`);
      }
      assert.deepEqual(await evaluate(`(async()=>{
        const {setHeaderRunStatus}=await import('/features/shell/run-status.js');const chip=document.querySelector(${JSON.stringify(selector)}).querySelector('.ds-run-status');
        setHeaderRunStatus(chip,'Running','Other active source');await Promise.resolve();await Promise.resolve();const detail=chip.dataset.tooltip;
        const long='A new longer status';setHeaderRunStatus(chip,long);await Promise.resolve();await Promise.resolve();
        const caption=chip.querySelector('.ds-run-status-text'), fits=caption.scrollWidth<=caption.clientWidth+1 && !chip.dataset.tooltip;
        chip.title='Ready';chip.dataset.dsTooltipTitle='Ready';setHeaderRunStatus(chip,'Ready');await Promise.resolve();await Promise.resolve();
        return [detail,fits,chip.getAttribute('title'),chip.getAttribute('data-ds-tooltip-title'),chip.getAttribute('data-tooltip'),chip.hasAttribute('data-no-tooltip')];
      })()`), ['Running · Other active source', true, null, null, null, true], `${page}: useful detail survives; a new caption is not cut and stale duplicate cache is removed`);
      const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).querySelector('.ds-run-status').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await sleep(350);
      assert.equal(await evaluate('Array.from(document.querySelectorAll(".ds-tooltip")).some(t=>t.textContent==="Ready")'), false, `${page}: hovering produces no Ready tooltip`);
    }
  });
});
