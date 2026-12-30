import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { createServer } from '@xr-build/control-panel/dev';
import { REPO } from '../src/env.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { freePort } from '../src/host-runner.ts';
import { navigationItems, managedToolDestination } from '../ui/features/shell/navigation.js';
import { validateToolLinks } from '../src/navigation.ts';
import { withBrowser } from './browser-fixture.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
// Native-port fitting, scalar import/export and marker/manual UI behavior run in the hand-input owner suite.

const parent = process.env.XRB_TEST_ROOT ?? path.resolve(REPO, '.artifacts');
const freshRoot = `const old=document.getElementById('calibration-root'),root=old.cloneNode(true);for(const select of root.querySelectorAll('select')){const wrapper=select.closest('.ds-select');if(wrapper)wrapper.replaceWith(select);delete select.dataset.dsSelect;select.classList.remove('ds-native-select');select.removeAttribute('tabindex');}old.replaceWith(root);`;
async function fixture(t: TestContext, disabled: boolean, run: (base: string, root: string, app: ReturnType<typeof createServer>) => Promise<void>) {
  const root = await temporaryDirectory(t, { prefix: 'calibration' }), port = await freePort();
  if (disabled) await fs.writeFile(path.join(root, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const app = createServer({ repo: REPO, workspace: root, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${port}`, root, app); } finally { await app.close(); }
}
test('Calibration is a reserved core module, not an optional or old laboratory route', async t => {
  const items = navigationItems('http://127.0.0.1:5180', [], 'calibration');
  assert.equal(items.find(i => i.id === 'calibration')?.current, true);
  assert.equal(items.find(i => i.id === 'calibration')?.href, 'http://127.0.0.1:5180/calibration/');
  assert.throws(() => managedToolDestination('/calibration/', 'http://127.0.0.1:5180'));
  assert.throws(() => validateToolLinks({ tools: [{ id: 'calibration', label: 'Other', route: '/other/', module: 'other.mjs' }] }));
  await fixture(t, false, async (base, root, app) => {
    const page = await fetch(base + '/calibration/'); assert.equal(page.status, 200); const html = await page.text(); assert.doesNotMatch(html, /Camera B → A transform|Checking calibration plugin/); assert.match(html, /ds-loading-card[\s\S]*ds-progress-spinner[\s\S]*Loading/);
    const status = await fetch(base + '/api/calibration').then(r => r.json());
    assert.equal(status.available, true, status.reason); assert.equal(status.capture.available, false); assert.match(status.capture.reason, /Native bridge|Camera device SDK/);
    assert.equal((await fetch(base + status.module)).status, 200);
    const marker = await fetch(base + '/calibration/tools/assets/tag36h11-0.svg'); assert.equal(marker.status, 200); assert.equal(marker.headers.get('content-type'), 'image/svg+xml'); assert.match(marker.headers.get('content-disposition') || '', /attachment/);
    assert.equal((await fetch(base + '/calibration/tools/assets/APRILTAG-LICENSE.txt')).status, 200);
    for (const file of ['src/main.ts', 'src/live/estimator.ts', 'src/live/rgbd/reconstruction.ts', 'src/live/multiview/fusion.ts', '../bridge/server.mjs']) assert.equal((await fetch(base + '/calibration/tools/' + file)).status, 404);
    for (const route of ['/hands-diagnostics/', '/hand-tracking/']) assert.equal((await fetch(base + route)).status, 404);
    const prefs = await fetch(base + '/api/calibration/preferences').then(r => r.json()); assert.deepEqual(prefs.values, {});
    await assert.rejects(fs.stat(path.join(root, 'config')), /ENOENT/); assert.equal(app.panel.jobs.list().length, 0); assert.equal(app.panel.runner.busy, false);
  });
});
test('shared capture exclusion blocks competing tools, setup and app preparation until release', async t => {
  await fixture(t, false, async (base, _root, app) => {
    const release = app.panel.acquireCapture('Calibration');
    assert.throws(() => app.panel.acquireCapture('Other'), /owns capture/);
    assert.throws(() => app.panel.setupBundledServices(), /owns capture/);
    const update = await fetch(base + '/api/update', { method: 'POST', headers: { Origin: base } }); assert.equal(update.status, 409); assert.match((await update.json()).error, /owns capture/);
    const project = { id: 'sample', dir: 'unused', manifest: { kind: 'app', name: 'Sample', version: '0.1.0' } } as any;
    await assert.rejects(app.panel.run(project, 'built'), /owns capture/);
    await assert.rejects(app.panel.preview(project, 'built', 'token', { clientPort: 1234 }), /owns capture/);
    // Prepared launches skip their own busy-job check, but must still respect capture ownership.
    const panel = app.panel as unknown as { refuseIfBusy(id: string): void };
    const refuseIfBusy = panel.refuseIfBusy;
    panel.refuseIfBusy = () => assert.fail('A prepared launch must not reject its own job');
    const prepared = { line() {}, async run() {} }, bundled = { ...project, readOnly: true };
    try {
      await assert.rejects(app.panel.run(bundled, 'built', {}, prepared), /owns capture/);
      await assert.rejects(app.panel.preview(bundled, 'built', 'token', { clientPort: 1234 }, prepared), /owns capture/);
    } finally { panel.refuseIfBusy = refuseIfBusy; }
    release(); release(); const next = app.panel.acquireCapture('Other'); next();
  });
});
test('Debug Test: only the current capture owner can reach run and preview admission', async t => {
  await fixture(t, false, async (_base, workspace, { panel, port }) => {
    const catalog = await discoverProjectCatalog(REPO, workspace, workspace);
    const project = catalog.projects.find(entry => entry.key === 'bundled:ui-kit')?.project;
    assert.ok(project);
    // Both PC launches must reach platform validation for the owner, without starting an app or touching a device.
    const slot = await panel.runSettings.slot(project);
    await panel.runSettings.saveSlot(project, { platform: 'headset', revision: slot.revision });
    const run = () => panel.run(project, 'built');
    const preview = () => panel.preview(project, 'built', 'preview', { clientPort: port });
    const held = /Debug Test owns capture/, admitted = /The app's Run platform is Headset/;
    const first = panel.acquireTestCapture();
    try {
      for (const launch of [run, preview]) {
        await assert.rejects(launch, held);
        await assert.rejects(panel.withTestCapture(async () => { await Promise.resolve(); await launch(); }), admitted);
      }
    } finally { first(); }
    assert.throws(() => panel.withTestCapture(run), /Test ownership ended/);
    const second = panel.acquireTestCapture();
    try {
      first();
      await assert.rejects(run, held);
      await assert.rejects(panel.withTestCapture(run), admitted);
    } finally { second(); }
  });
});
test('missing calibration contribution does not remove the page or silently start setup', async t => {
  await fixture(t, true, async (base, root) => {
    const status = await fetch(base + '/api/calibration').then(r => r.json()); assert.equal(status.available, false); assert.match(status.reason, /not installed/);
    assert.equal((await fetch(base + '/calibration/')).status, 200); await assert.rejects(fs.stat(path.join(root, 'config')), /ENOENT/);
  });
});
test('Calibration browser opens passively in existing panel styles', { skip: !process.env.XRB_TEST_BROWSER }, async t => {
  await fixture(t, false, async (base, root) => withBrowser(async browser => {
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await browser.navigate(base + '/calibration/', "document.querySelector('#calibration-root')?.hidden === false");
    assert.equal(await browser.evaluate("document.querySelector('#cal-connect').disabled"), true);
    assert.match(await browser.evaluate("document.querySelector('[data-toast-id=calibration-availability]').textContent"), /Native bridge|Camera device SDK/);
    assert.equal(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await browser.evaluate("document.getElementById('cal-method').closest('.dropdown').querySelector('.dropdown-btn').click()");
    await browser.evaluate("[...document.querySelectorAll('[role=option]')].find(option=>option.textContent==='Marker').click()");
    assert.equal(await browser.evaluate("document.getElementById('cal-marker-assets').hidden"), false);
    await browser.evaluate("document.getElementById('cal-method').closest('.dropdown').querySelector('.dropdown-btn').click()");
    await browser.evaluate("[...document.querySelectorAll('[role=option]')].find(option=>option.textContent==='Manual targets').click()");
    await browser.evaluate("document.querySelector('#calibration-menu-button').click()");
    assert.equal(await browser.evaluate("document.querySelector('[data-navigation=calibration]').getAttribute('aria-current')"), 'page');
    await browser.evaluate("document.querySelector('#calibration-menu-button').click()");
    const metrics = await browser.send('Page.getLayoutMetrics');
    const shot = await browser.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: metrics.cssContentSize.width, height: metrics.cssContentSize.height, scale: 1 } }); await fs.writeFile(path.join(parent, 'calibration-default.png'), Buffer.from(shot.data, 'base64'));
    await fs.writeFile(path.join(parent, 'calibration-default-dimensions.json'), JSON.stringify(await browser.evaluate('({outerWidth,outerHeight,innerWidth,innerHeight,dpr:devicePixelRatio})')));
    await assert.rejects(fs.stat(path.join(root, 'config')), /ENOENT/);
  }));
});

test('fewer than two native depth cameras gives a concise reason and cannot start capture', { skip: !process.env.XRB_TEST_BROWSER }, async t => {
  await fixture(t, false, async base=>withBrowser(async browser=>{
    await browser.navigate(base+'/calibration/',"document.querySelector('#calibration-root')?.hidden === false");
    await browser.evaluate(`(async()=>{const {mountCalibration,calibrationRequest}=await import('/calibration/tools/calibration-browser.mjs');${freshRoot}window.__started=0;window.__dispose=await mountCalibration(root,{capture:{available:true},request:(url,options)=>url==='/api/calibration/capture'?Promise.resolve({id:'fake',cameras:[{},{}]}):calibrationRequest(url,options),createCamera:()=>({async connect(){},async start(){window.__started++;},async stop(){},disconnect(){},snapshot(){return{devices:[]};}})});document.getElementById('cal-connect').click();})()`);
    await new Promise(r=>setTimeout(r,30));assert.equal(await browser.evaluate("document.getElementById('cal-capture-status').textContent"),'Two compatible depth cameras are required.');assert.equal(await browser.evaluate("document.getElementById('cal-start').disabled"),true);assert.equal(await browser.evaluate('window.__started'),0);await browser.evaluate('window.__dispose()');
  }));
});
