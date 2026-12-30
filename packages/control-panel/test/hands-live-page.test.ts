import assert from 'node:assert/strict';
import test from 'node:test';
import { PROVIDER_CHOICES } from './helpers/hands-provider.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { discoverHandProviders } from '../src/hand-providers.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { IDLE_RATE } from '../ui/features/apps/header-rates.js';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
const worker = process.env.XRB_TEST_PROVIDER_WORKER, helper = process.env.XRB_TEST_ACQUISITION_HELPER, dll = process.env.XRB_TEST_PROVIDER_DLL;
test('top-level Start/Stop and SDK pinch/drag use actual native frames, preserve appearance holds, clear geometry/Stop, and report empty frames honestly', { skip: !worker || !helper || !dll || !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-live-page' }), port = await freePort(), plugin = path.join(workspace, 'plugins/fixture');
  await fs.mkdir(path.join(plugin, 'bin'), { recursive: true }); const binary = path.join(plugin, 'bin/app_session_test.dll'); await fs.copyFile(dll!, binary);
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Fixture input', type: 'input', version: '1.0.0', handProviders: [{ version: 1, id: 'fixture', runtimeName: 'session-test', transport: 'native', purpose: 'tracked' }] }));
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  let state = await readHandsState(REPO, workspace); await saveHandsState(REPO, workspace, { owner: 'workspace:fixture', id: 'fixture' }, state.revision);
  const immutable = new Map<string, Buffer>();
  for (const [relative, content] of [['recordings/kept.csv', 'existing recording bytes'], ['projects/unsorted/kept/index.js', 'export const keep = 42;'], ['config/plugins/fixture/calibration.json', '{"keep":"calibration bytes"}'], ['plugins/fixture/keep.bin', 'plugin-owned bytes']]) {
    const file = path.join(workspace, relative); await fs.mkdir(path.dirname(file), { recursive: true }); const bytes = Buffer.from(content); await fs.writeFile(file, bytes); immutable.set(file, bytes);
  }
  immutable.set(path.join(workspace, 'xrb-plugins.json'), await fs.readFile(path.join(workspace, 'xrb-plugins.json')));
  const profileFile = path.join(workspace, 'config/hands/profile.json'), profile = JSON.parse(await fs.readFile(profileFile, 'utf8')); profile.unrelated = { keep: [1, 2, 3] }; await fs.writeFile(profileFile, JSON.stringify(profile));
  const app = createServer({ repo: REPO, workspace, port }); let empty = false, stream = 'normal';
  const inventory = async () => ({ providers: [{ role: 'input' as const, name: 'session-test', builtin: false, version: '0.0.1', description: 'test-built ABI fixture', path: binary }], rejected: [], error: null });
  app.panel.nativeProviders = inventory;
  const deps = (app.panel.handSessions as any).deps; deps.testScope = randomBytes(32).toString('hex');
  deps.prepare = async (request: any) => {
    const state = await readHandsState(REPO, workspace), registry = await discoverHandProviders(REPO, workspace, inventory);
    assert.equal(request.provider.id, 'fixture'); assert.equal(request.revision, state.revision); assert.equal(request.registryRevision, registry.revision);
    return { workerExe: worker, helperExe: helper, runtimeName: 'session-test', pluginPath: binary, config: { testHold: true, empty, invalidConfidence: stream === 'malformed', sporadic: stream === 'malformed', stallRecover: stream === 'stall-recover', stall: stream === 'stall' }, source: { owner: 'workspace:fixture', id: 'fixture', label: 'Fixture input', version: '0.0.1' }, profile: state.profile, revision: state.revision };
  };
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  try {
    const registry = await discoverHandProviders(REPO, workspace, inventory); assert.ok(registry.providers.some(p => p.id === 'fixture'), JSON.stringify(registry));
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const wait = async (expression: string) => {
        for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(50); }
        assert.fail(`${expression}\n${JSON.stringify(await evaluate(`({button:document.querySelector('#hands-start-stop')?.outerHTML,state:document.querySelector('#hands-live-state')?.outerHTML,log:document.querySelector('#run-log')?.textContent.slice(-2000),errors:window.scriptErrors,active:window.livePage?.session.active,stopping:window.livePage?.session.stopping})`))}\n${JSON.stringify(app.panel.handSessions.status())}`);
      };
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.scriptErrors=[];addEventListener('error',e=>scriptErrors.push(e.message));addEventListener('unhandledrejection',e=>scriptErrors.push(String(e.reason)));` });
      await navigate(app.url + 'hands/', `document.querySelector('#hands-start-stop')`);
      await wait(`!document.querySelector('#hands-start-stop').disabled`).catch(async error => { throw new Error(error.message + ' ' + JSON.stringify(await evaluate(`({errors:window.scriptErrors, button:document.querySelector('#hands-start-stop').outerHTML, state:document.querySelector('#hands-live-state').outerHTML, title:document.querySelector('#hands-start-stop').title, message:document.querySelector('#hands-message').textContent, error:document.querySelector('#hands-view-error').textContent, provider:document.querySelector('#hands-provider').value})`))); });
      await evaluate(`(async()=>{window.livePage=(await import('/pages/hands.js')).handsPage;window.captureCalls=0;if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{captureCalls++;throw Error('forbidden camera')};})()`);
      assert.equal(app.panel.handSessions.busy, false);
      // Object is deliberately off in a fresh viewer. Enable it through the normal View control
      // before asserting SDK target holds; hidden targets must not accept interaction.
      assert.equal(await evaluate('livePage.view.testState.visible'), false, 'Object starts hidden');
      await evaluate(`(()=>{const options=document.querySelector('#hands-view-options');options.value=JSON.stringify(['object']);options.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      assert.equal(await evaluate('livePage.view.testState.visible'), true, 'explicit View Object selection enables targets');
      assert.equal(await evaluate(`document.querySelector('#hands-save, #hands-reload, #hands-recordings-panel, #hands-session-status') === null`), true);
      assert.equal(await evaluate(`document.querySelector('[data-action="apply"]') === null`), true);
      assert.equal(await evaluate(`document.querySelector('#hands-start-stop').getBoundingClientRect().top < document.querySelector('#hands-provider').closest('.dropdown').getBoundingClientRect().top`), true);
      // Cancel before the controller's source read completes: no delayed consent may open a worker.
      await evaluate(`(()=>{window.originalFetch=fetch;window.startReadHeld=false;window.fetch=(url,options)=>{if(!startReadHeld&&url==='/api/hands'&&options?.method==='GET'){startReadHeld=true;return new Promise(resolve=>{window.releaseStartRead=()=>resolve(originalFetch(url,options))})}return originalFetch(url,options)};document.querySelector('#hands-start-stop').click();})()`);
      await wait('window.startReadHeld===true');
      await evaluate(`document.querySelector('#hands-start-stop').click();window.fetch=originalFetch;releaseStartRead();`); await sleep(150);
      assert.equal(app.panel.handSessions.busy, false); assert.equal(await evaluate('livePage.session.active'), false);
      await wait(`!document.querySelector('#hands-start-stop').disabled`);
      await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait(`livePage.view.testState.pinch.held && livePage.view.testState.drag.held`);
      await wait(`Number(document.querySelector('#hands-tracking-fps').textContent)>0`);
      await wait('livePage.view.testState.drag.moves > 0');
      await evaluate(`window.ends=[];livePage.view.testTargets.forEach(t=>t.on(e=>{if(e.type==='end')ends.push(e.reason)}))`);
      // Actual ordered service delivery, not direct view edits; appearance must not end either hold.
      await evaluate(`(()=>{const f=document.querySelector('[data-field="appearance.opacity"]');f.value='.7';f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait('livePage.view.profile.appearance.opacity===.7');
      assert.deepEqual(await evaluate('ends'), []); assert.equal(await evaluate('livePage.view.testState.drag.held'), true);
      const proof = path.join(workspace, 'proof'); await fs.mkdir(proof, { recursive: true });
      const dimensions = await evaluate('({outerWidth,outerHeight,innerWidth,innerHeight,devicePixelRatio})');
      await fs.writeFile(path.join(proof, 'hands-live-default-dimensions.json'), JSON.stringify(dimensions, null, 2));
      await fs.writeFile(path.join(proof, 'hands-live-default.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await sleep(100);
      await fs.writeFile(path.join(proof, 'hands-live-desktop.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await evaluate(`document.documentElement.dataset.theme='light'`); await sleep(100);
      await fs.writeFile(path.join(proof, 'hands-live-light.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await evaluate(`document.documentElement.dataset.theme='dark'`);
      // Real browser/service/native-worker recovery: expire only test-owned capabilities, never reload/adopt.
      await evaluate('window.beforeRenewal=livePage.session.recordingSource().epoch;window.sameDocument=true');
      const pages: Map<string, number> = (app.panel.handSessions as any).pages;
      for (const owner of pages.keys()) pages.set(owner, -1);
      await wait('!livePage.session.active && !livePage.session.stopping && !livePage.view.testState.drag.held && !livePage.view.testState.pinch.held');
      for (let i = 0; app.panel.handSessions.busy && i < 250; i++) await sleep(20);
      assert.equal(app.panel.handSessions.busy, false); assert.equal(await evaluate('livePage.view.currentHands.length'), 0);
      await wait(`document.querySelector('#hands-start-stop').textContent==='Start' && !document.querySelector('#hands-start-stop').disabled`);
      await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait('livePage.view.testState.pinch.held && livePage.view.testState.drag.held');
      assert.equal(await evaluate('sameDocument'), true);
      assert.equal(await evaluate('beforeRenewal!==livePage.session.recordingSource().epoch'), true);
      await evaluate('ends=[]');
      await evaluate(`(()=>{const f=document.querySelector('[data-field="offsetMm.x"]');f.value='15';f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait('livePage.view.profile.offsetMm.x===15');
      assert.ok((await evaluate('ends')).includes('lost')); assert.equal((await evaluate('ends')).includes('release'), false);
      await wait('livePage.view.testState.pinch.held && livePage.view.testState.drag.held');
      assert.equal(await evaluate(`${PROVIDER_CHOICES}.includes("core/webxr")`), false, 'unsaved built-ins are intentionally absent from the picker');
      await evaluate(`(()=>{const s=document.querySelector('#hands-provider');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait('livePage.snapshot.selected===null');
      assert.equal(await evaluate('livePage.session.recordingSource().source.id'), 'fixture', 'autosaving no source never replaces active acquisition');
      // A saved app-only source is supported, but must not be selected through a nonexistent option.
      state = await readHandsState(REPO, workspace); await saveHandsState(REPO, workspace, { owner: 'core', id: 'webxr' }, state.revision);
      await wait(`livePage.snapshot.selected?.id==='webxr'`);
      assert.equal(await evaluate('livePage.session.recordingSource().source.id'), 'fixture', 'an externally saved app-only source also leaves active acquisition unchanged');
      assert.equal(app.panel.handSessions.status().source?.label, 'Fixture input', 'active acquisition retains its original source label');
      assert.equal(await evaluate(`document.querySelector('#hands-live-state').textContent`), 'Running', 'the status pill reports the phase, not the saved provider');
      await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait(`document.querySelector('#hands-start-stop').textContent==='Start'`);
      assert.equal(await evaluate('livePage.view.currentHands.length'), 0); assert.equal(await evaluate('livePage.view.testState.drag.held'), false); assert.equal(await evaluate('livePage.view.testState.pinch.held'), false);
      assert.equal(await evaluate(`document.querySelector('#hands-tracking-fps').textContent`), IDLE_RATE); assert.equal(app.panel.handSessions.busy, false);
      // WebXR stays app-only guidance, never a native/synthetic fallback: Start explains instead of starting.
      await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait(`/WebXR requires its explicit app XR session/.test(document.querySelector('.ds-toast')?.textContent ?? '')`);
      assert.equal(app.panel.handSessions.busy, false, 'no session starts for a WebXR choice');
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', x: 300, y: 220, clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', x: 300, y: 220, clickCount: 1 });
      assert.equal(await evaluate('livePage.view.testState.pinch.starts + livePage.view.testState.drag.starts'), 0, 'mouse cannot count as a tracked-hand check');
      await evaluate(`(()=>{const s=document.querySelector('#hands-provider');s.value='workspace:fixture/fixture';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait(`livePage.snapshot.selected?.id==='fixture' && !document.querySelector('#hands-start-stop').disabled`);
      empty = true; await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait(`document.querySelector('#hands-live-state').textContent==='Running' && document.querySelector('#hands-display-choices .hands-display-state')?.textContent==='No hands' && Number(document.querySelector('#hands-tracking-fps').textContent)>0`);
      assert.equal(await evaluate('livePage.view.currentHands.length'), 0); assert.equal(await evaluate('captureCalls'), 0);
      await send('Emulation.setDeviceMetricsOverride', { width: 380, height: 800, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, JSON.stringify(await evaluate(`({width:innerWidth, scrollWidth:document.documentElement.scrollWidth, overflow:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(el=>({tag:el.tagName,id:el.id,classes:String(el.className),right:el.getBoundingClientRect().right})).slice(0,12)})`)));
      await fs.writeFile(path.join(proof, 'hands-live-responsive.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await wait('!livePage.session.active && !livePage.session.stopping');
      empty = false; stream = 'malformed';
      await evaluate(`document.querySelector('#hands-start-stop').click()`);
      // Session diagnostics are recorded by the panel and listed in the console's Logs under Hands.
      await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
      await wait(`[...document.querySelectorAll('#run-log .entry[data-source="hands"]')].some(e=>e.textContent.includes('confidence-range; joint 8; count'))`);
      assert.ok(app.panel.activity.list().some(entry => entry.source === 'hands' && entry.text.includes('confidence-range; joint 8; count')));
      await fs.writeFile(path.join(proof, 'hands-rejection-diagnostic.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await sleep(1200); assert.equal(await evaluate('livePage.session.active'), true, 'healthy frames reset transient rejection rate');
      // Restart regression: let a real page refresh finish after the new session submits its profile but before the viewport paints it.
      await evaluate(`(()=>{
        const view = livePage.view, apply = view.setProfile, frame = window.requestAnimationFrame, held = [];
        window.requestAnimationFrame = callback => frame.call(window, () => held.push(callback));
        view.setProfile = function(profile, options) {
          const applied = apply.call(view, profile, options);
          if (Object.hasOwn(options, 'correction') && !window.restartProfile) {
            window.restartSnapshot = livePage.snapshot;
            window.restartProfile = applied;
          }
          return applied;
        };
        window.resumeRestartFrames = () => {
          window.requestAnimationFrame = frame;
          view.setProfile = apply;
          for (const callback of held) frame.call(window, callback);
        };
        document.querySelector('#hands-start-stop').click();
      })()`);
      try {
        await wait(`document.querySelector('#hands-start-stop').textContent==='Start' && !document.querySelector('#hands-start-stop').disabled`);
        stream = 'stall-recover'; await evaluate(`document.querySelector('#hands-start-stop').click()`);
        await wait('!!window.restartProfile');
        app.panel.events.emit('plugins-changed', {});
        await wait('livePage.snapshot !== window.restartSnapshot');
      } finally { await evaluate('window.resumeRestartFrames()'); }
      assert.equal(await evaluate('window.restartProfile'), true, 'the refresh must not displace the restarted session’s first profile');
      await wait(`document.querySelector('#hands-live-state').textContent==='Running'`);
      await wait(`document.querySelector('#hands-live-state').textContent==='Running' && document.querySelector('#hands-display-choices .hands-display-state')?.textContent==='Stalled'`);
      assert.equal(await evaluate(`document.querySelector('#hands-tracking-fps').textContent`), IDLE_RATE);
      assert.equal(await evaluate('livePage.view.testState.drag.held'), false);
      await fs.writeFile(path.join(proof, 'hands-stalled.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await wait(`document.querySelector('#hands-live-state').textContent==='Running' && document.querySelector('#hands-display-choices .hands-display-state')?.textContent==='Running' && Number(document.querySelector('#hands-tracking-fps').textContent)>0`);
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await wait(`document.querySelector('#hands-start-stop').textContent==='Start' && !document.querySelector('#hands-start-stop').disabled`);
      stream = 'stall'; await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait(`document.querySelector('#hands-display-choices .hands-display-state')?.textContent==='Stalled'`);
      for (let i = 0; i < 300 && app.panel.handSessions.busy; i++) await sleep(50);
      assert.equal(app.panel.handSessions.busy, false, 'stalled acquisition really ends before next Start');
      await wait(`document.querySelector('#hands-start-stop').textContent==='Start' && !document.querySelector('#hands-start-stop').disabled`);
      assert.match(app.panel.activity.list().filter(entry => entry.source === 'hands').map(entry => entry.text).join(' | '), /10 seconds|usable frames|stalled/i);
      stream = 'normal'; await evaluate(`document.querySelector('#hands-start-stop').click()`);
      await wait(`document.querySelector('#hands-live-state').textContent==='Running'`);
      const previous = (app.panel.handSessions as any).current;
      await evaluate(`(()=>{const f=document.createElement('iframe');f.id='other-hands-page';f.style='position:fixed;left:0;top:0;width:800px;height:700px;z-index:9999';f.src='/hands/';document.body.append(f)})()`);
      await wait(`document.querySelector('#other-hands-page').contentDocument.querySelector('#hands-start-stop')?.textContent==='Take over' && !document.querySelector('#other-hands-page').contentDocument.querySelector('#hands-start-stop').disabled`);
      assert.equal((app.panel.handSessions as any).current.id, previous.id, 'opening another page is passive');
      await evaluate(`document.querySelector('#other-hands-page').contentDocument.querySelector('#hands-start-stop').click()`);
      await wait(`document.querySelector('#other-hands-page').contentDocument.querySelector('#hands-live-state')?.textContent==='Running'`).catch(async error => { throw new Error(error.message + ' ' + JSON.stringify({ previousId: previous.id, service: app.panel.handSessions.status(), page: await evaluate(`(()=>{const d=document.querySelector('#other-hands-page').contentDocument;return {button:d.querySelector('#hands-start-stop')?.outerHTML,state:d.querySelector('#hands-live-state')?.outerHTML,message:d.querySelector('#hands-view-empty')?.textContent,error:d.querySelector('#hands-view-error')?.textContent}})()`) })); });
      assert.notEqual((app.panel.handSessions as any).current.id, previous.id);
      assert.ok(previous.child.exitCode !== null || previous.child.signalCode !== null, 'the designated old worker launcher joined before takeover');
      await wait('!livePage.session.active && !livePage.session.stopping');
      await evaluate(`document.querySelector('#other-hands-page').contentDocument.querySelector('#hands-start-stop').click()`);
      await wait(`document.querySelector('#other-hands-page').contentDocument.querySelector('#hands-start-stop')?.textContent==='Start'`);
      await evaluate(`document.querySelector('#other-hands-page').remove()`);
      await wait(`document.querySelector('#hands-start-stop').textContent==='Start' && !document.querySelector('#hands-start-stop').disabled`);
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await wait(`document.querySelector('#hands-live-state').textContent==='Running'`);
      const beforeReload = (app.panel.handSessions as any).current;
      await evaluate('window.reloadWitness=true'); await send('Page.reload');
      await wait(`!window.reloadWitness && document.querySelector('#hands-start-stop') && document.body?.dataset.handsView==='ready'`);
      await evaluate(`(async()=>{window.livePage=(await import('/pages/hands.js')).handsPage})()`);
      await wait(`document.querySelector('#hands-start-stop').textContent==='Start' && !document.querySelector('#hands-start-stop').disabled`);
      assert.equal(app.panel.handSessions.busy, false, 'reload cleans stale ownership without starting capture');
      assert.ok(beforeReload.child.exitCode !== null || beforeReload.child.signalCode !== null);
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await wait(`document.querySelector('#hands-live-state').textContent==='Running'`);
      assert.notEqual((app.panel.handSessions as any).current.id, beforeReload.id);
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await wait(`document.querySelector('#hands-start-stop').textContent==='Start'`);
    });
    for (const [file, bytes] of immutable) assert.deepEqual(await fs.readFile(file), bytes, path.relative(workspace, file));
    assert.deepEqual(JSON.parse(await fs.readFile(profileFile, 'utf8')).unrelated, { keep: [1, 2, 3] });
  } finally { await app.close(); }
});
