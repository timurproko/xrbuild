import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Rebuild refuses browser restart/preflight races without a failed dialog and wraps real failure summaries', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'rebuild-restart-browser' });
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    const blocked = await evaluate(`(async()=>{document.xrbPanelRestarting=true;const m=await import('/features/console/rebuild-dialog.js');return await m.rebuildHostInPlace(location.origin)})()`);
    assert.equal(blocked, null);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-rebuild-dialog][open]')`), false);
    await evaluate(`document.xrbPanelRestarting=false;window.__posts=0;window.__setupStarted=false;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/host/setup'){__setupStarted=true;return new Promise(resolve=>window.__releaseSetup=()=>resolve(Response.json({canBuild:true})));}
      if(route==='/api/host/rebuild'){__posts++;return Promise.resolve(Response.json({error:'The panel is restarting'},{status:503}));}
      return actualFetch(url,init);
    };window.__work=import('/features/console/rebuild-dialog.js').then(m=>m.rebuildHostInPlace(location.origin));void 0;`);
    for (let i = 0; i < 80 && !await evaluate('__setupStarted'); i++) await sleep(30);
    assert.equal(await evaluate('__setupStarted'), true);
    await evaluate(`document.xrbPanelRestarting=true;__releaseSetup();__work`);
    assert.equal(await evaluate('__posts'), 0, 'restart during preflight never starts Rebuild');
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-rebuild-dialog][open]')`), false);
    await evaluate(`document.xrbPanelRestarting=false;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;if(route==='/api/host/setup')return Promise.resolve(Response.json({canBuild:true}));if(route==='/api/host/rebuild')return Promise.resolve(Response.json({error:'The panel is restarting'},{status:503}));return actualFetch(url,init);}`);
    assert.equal(await evaluate(`import('/features/console/rebuild-dialog.js').then(m=>m.rebuildHostInPlace(location.origin))`), null);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-rebuild-dialog][open]')`), false, 'a restarting response is not a failed build');
    const reason = 'Host rebuild is already running in a different builder. Wait for the active build to finish before retrying; the current runtime and other processes have not been changed.';
    await evaluate(`import('/features/console/rebuild-dialog.js').then(m=>{const progress=m.rebuildProgressDialog();window.__failureDialog=progress.element;progress.show(null,${JSON.stringify(reason)});})`);
    const state = await evaluate(`(()=>{const p=window.__failureDialog.querySelector('[data-xrb-rebuild-message]');return {text:p.textContent,display:getComputedStyle(p).display,overflow:getComputedStyle(p).overflow,allVisible:p.clientHeight>=p.scrollHeight}})()`);
    assert.equal(state.text, reason); assert.equal(state.display, 'block'); assert.equal(state.overflow, 'visible'); assert.equal(state.allVisible, true);
  });
});
