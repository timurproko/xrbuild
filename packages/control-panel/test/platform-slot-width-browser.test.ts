import assert from 'node:assert/strict';
import test from 'node:test';
import { packager as desktopPackager } from '@xr-build/desktop-package/testing';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const fakePackager = (name: string, target?: string) => ({ dir: '', packager: { name, label: name === 'headset' ? 'Headset' : 'Station', target,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw Error('No builds in UI fixture'); } } as any });

test('paired slot width uses only min-width; main geometry survives surfaces, narrow windows, fonts and zoom', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager: desktopPackager }, fakePackager('headset', 'webxr'), fakePackager('station')], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const read=fetch;window.fetch=async(...args)=>{const response=await read(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return new Response(JSON.stringify({...data,standaloneTargets:['webxr']}),{headers:{'content-type':'application/json'}});}return response;};})()` });
    const until = async (expression: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    const metrics = () => evaluate(`(()=>{const group=document.querySelector('.platform-options'),probe=group.cloneNode(true);Object.assign(probe.style,{position:'fixed',left:'-10000px',top:'0',visibility:'hidden',width:'max-content'});for(const b of probe.querySelectorAll('button'))b.style.minWidth='';document.body.append(probe);const natural=Object.fromEntries([...probe.querySelectorAll('button')].map(b=>[b.dataset.choice,b.getBoundingClientRect().width]));probe.remove();return {total:group.getBoundingClientRect().width,next:document.querySelector('#settings .settings-tools')?.getBoundingClientRect().left,buttons:[...group.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect(),s=getComputedStyle(b),range=document.createRange();range.selectNodeContents(b);const text=range.getBoundingClientRect();return {id:b.dataset.choice,width:r.width,natural:natural[b.dataset.choice],height:r.height,padding:[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft],centre:(text.left-r.left)-(r.right-text.right),children:b.children.length,inline:[...b.style]};})};})()`);
    const surface = async (name: string) => { await evaluate(`document.querySelector('[data-surface="${name}"]').click()`); await until(`document.querySelector('[data-surface="${name}"]').getAttribute('aria-selected')==='true'`); };
    await navigate(f.server.url, `!!document.querySelector('#component-settings [name="display"]')`);
    // In a labeled field the Platform tabs are as tall as an input or select, the field control height token; Chrome keeps
    // layout sizes in 1/64 px steps, so the tabs and the token may round apart by one step.
    const fieldControlHeight = await evaluate(`(()=>{const probe=document.createElement('div');probe.style.height='var(--ds-select-h)';document.querySelector('#settings').append(probe);const height=probe.getBoundingClientRect().height;probe.remove();return height;})()`);
    for (const width of [1440, 760]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1100, deviceScaleFactor: 1, mobile: false });
      await surface('display'); await until(`!!document.querySelector('[data-choice="webxr:"]')?.style.minWidth`);
      const run = await metrics(); await surface('build'); await until(`!!document.querySelector('[data-choice="host:station"]')?.style.minWidth`);
      const build = await metrics(), browser = run.buttons.find((b: any) => b.id === 'webxr:'), station = build.buttons.find((b: any) => b.id === 'host:station');
      assert.equal(browser.width, Math.ceil(Math.max(browser.natural, station.natural)));
      assert.ok(Math.abs(browser.width - station.width) <= .5); assert.equal(run.total, build.total);
      // Platform-row tools start at the same place where both surfaces have some (item 5 moved Fullscreen/2D off the row,
      // so a Desktop Run without a dev script has none).
      if (run.next !== undefined && build.next !== undefined) assert.equal(run.next, build.next);
      for (const row of [run, build]) for (const b of row.buttons) {
        assert.ok(Math.abs(b.height - fieldControlHeight) < 0.05, `${b.id} is ${b.height} px tall, a field control ${fieldControlHeight} px`); assert.deepEqual(b.padding, ['8px', '12px', '8px', '12px']); assert.ok(Math.abs(b.centre) <= 1); assert.equal(b.children, 0);
        const paired = ['webxr:', 'host:station'].includes(b.id);
        assert.deepEqual(b.inline, paired ? ['min-width'] : [], 'no grid, measure spans, width, padding or display overrides');
        if (!paired) assert.equal(b.width, b.natural, 'Desktop and Headset retain their natural main width');
      }
    }
    const original = (await metrics()).buttons.find((b: any) => b.id === 'host:station').width;
    await evaluate(`document.documentElement.style.fontSize='18px'`);
    await until(`parseFloat(document.querySelector('[data-choice="host:station"]').style.minWidth)>${original}`);
    const largerBuild = await metrics(); await surface('display'); const largerRun = await metrics(); assert.equal(largerRun.total, largerBuild.total);
    await evaluate(`document.documentElement.style.fontSize=''`);
    await until(`parseFloat(document.querySelector('[data-choice="webxr:"]').style.minWidth)===${original}`);
    await evaluate(`window.__slotProbes=0;new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.tagName==='BUTTON'&&n.style.left==='-10000px')window.__slotProbes++;}).observe(document.body,{childList:true})`);
    await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 1100, deviceScaleFactor: 1.25, mobile: false });
    // A zoom-only change keeps the window width, so no resize event arrives; the next render measures at the new zoom.
    await surface('build'); await until(`window.__slotProbes>0`);
    const zoomBuild = await metrics(); await surface('display'); const zoomRun = await metrics(); assert.equal(zoomBuild.total, zoomRun.total);
  });
});
