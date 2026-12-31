import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { LiveHands } from '../src/hands-live.ts';
import { handProfile } from '@app/runtime/core';
import { MSG_SET_HAND_PROFILE, MSG_HAND_PROFILE_ACK, decodeProfileControl, encodeProfileControl } from '@app/runtime/core';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function until(evaluate: (s: string) => Promise<any>, expression: string) {
  for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(25); }
  assert.fail(expression);
}
for (const presetName of ['Default', 'Mesh preset']) test(`Hands keeps preset ${presetName} icon-only with stable tabs across run and idle`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const presetId = presetName === 'Default' ? 'default' : 'p-launch-fixture';
  const workspace = await temporaryDirectory(t, { prefix: 'hands-tuning-ui' }), core = path.resolve(import.meta.dirname, '../../..');
  const plugin = path.join(workspace, 'plugins/example'); await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'runtime.exe'), 'inert fixture, never executed');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Example', type: 'plugin', version: '1.0.0', handMesh: { version: 1, id: 'surface', label: 'Example hand mesh', program: 'runtime.exe', settingsVersion: 1,
    settings: [{ key: 'quality', label: 'Quality', type: 'number', min: 1, max: 3, default: 2 }] } }));
  await saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);
  const original = await fs.readFile(path.join(workspace, 'config/hands/profile.json'), 'utf8');
  const app = createServer({ repo: core, workspace, port: await freePort() }), panel = app.panel as any;
  panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'metadata only' }], rejected: [], error: null });
  const sent: any[] = [];
  class Socket {
    onopen: any; onmessage: any; onclose: any; onerror: any; binaryType = '';
    constructor(_url: string) { queueMicrotask(() => this.onopen?.()); }
    send(data: ArrayBuffer) { const envelope = decodeProfileControl(data, MSG_SET_HAND_PROFILE); sent.push(envelope); queueMicrotask(() => this.onmessage?.({ data: encodeProfileControl(MSG_HAND_PROFILE_ACK, envelope) })); }
    close() {}
  }
  panel.nativeHandSocket = Socket;
  panel.activeHandSource = { owner: 'core', id: 'simulated' }; panel.nativeHandPolicy = 'native';
  const selected = { owner: 'workspace:example', id: 'surface' }, choice = { version: 1, selected, enabled: true, settings: { 'workspace:example/surface': { version: 1, values: { quality: 2 } } } };
  panel.runHandsDelivery.setLiveHands(new LiveHands(handProfile({ sizeFactor: .8, offsetMm: { x: 11 }, appearance: { opacity: .4 } }), 'a'.repeat(64)), choice,
    { projectId: 'fixture', projectName: 'Example app', presetId, presetName });
  let meshRevision = 'a'.repeat(64), generation = 1;
  panel.meshRun = { status: 'Ready', bindRevision: (revision: string) => { meshRevision = revision; }, configure: (_plugin: any, _values: any, revision: string) => { meshRevision = revision; generation++; }, stop: async () => {},
    state: () => ({ runId: 'fixture-mesh', phase: 'Ready', requestedGeneration: generation, appliedGeneration: generation, savedRevision: meshRevision, owner: selected.owner, id: selected.id, drawingGeneration: generation, reason: null, progress: null }) };
  panel.runner.s = { ...panel.runner.s, projectId: 'fixture', phase: 'running', channelUrl: 'ws://fixture' };
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, async () => { panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); await panel.stopMesh(); await app.close(); });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('xrb.hands.display','["skeleton","mesh"]');localStorage.setItem('xrb.hands.meshBrightness','1');localStorage.setItem('xrb.hands.presets.v2',JSON.stringify([{name:'Legacy hands',values:{adjust:{sizeFactor:1.1}}}]));` });
    await navigate(`${app.url}hands/`, `document.body?.dataset.handsView==='ready' && document.querySelector('[data-field="sizeFactor"]')?.value==='0.8' && document.querySelectorAll('#hands-display-choices input').length===2`);
    assert.equal(await evaluate(`document.querySelector('#hands-runtime-indicator')`), null);
    assert.equal(await evaluate(`document.querySelector('header').textContent.includes('Running app:')`), false);
    assert.equal(await evaluate(`document.querySelector('#hands-provider').disabled`), true);
    assert.equal(await evaluate(`document.querySelector('[data-field="offsetMm.x"]').value`), '11');
    assert.equal(await evaluate(`document.querySelector('[data-field="appearance.opacity"]').value`), '0.4');
    assert.equal(await evaluate(`document.querySelector('[data-mesh-field="quality"]').value`), '2', 'Mesh tab reflects the launch layer settings');
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').disabled`), true);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').dataset.presetId`), presetId);
    assert.equal(await evaluate(`document.querySelector('.hands-presets [aria-checked="true"]').textContent.trim()`), presetName);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').textContent.trim()`), '');
    const iconMarkup = await evaluate(`import('/design-system/design-system.js').then(({iconSvg})=>{const icon=document.createElement('span');icon.innerHTML=iconSvg('presets');return icon.innerHTML})`);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').innerHTML`), iconMarkup);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').dataset.tooltip`), 'Locked while app runs');
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').getAttribute('aria-label')`), `Preset: ${presetName} — locked while Example app runs`);
    const settleLayout = () => evaluate(`document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))`);
    const tabLayout = () => evaluate(`(()=>{const bar=document.querySelector('.hands-adjustment-tabs'),rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};return {button:rect(bar.querySelector('[data-presets-button]')),tabs:[...bar.querySelectorAll(':scope > [role="tab"]')].map(e=>({id:e.dataset.tab,hidden:e.hidden,...rect(e)}))}})()`);
    await settleLayout();
    const runningLayout = await tabLayout();
    assert.equal(runningLayout.button.width, 28);
    assert.deepEqual(runningLayout.tabs.map((tab: { id: string }) => tab.id), ['setup', 'geometry', 'appearance', 'post']);
    await assert.rejects(fs.stat(path.join(workspace, 'config/hands/presets.json')), /ENOENT/, 'opening runtime Hands does not import or mutate presets');
    const toggle = async (index: number, expected: boolean) => {
      await evaluate(`document.querySelectorAll('#hands-display-choices input')[${index}].click()`);
      await until(evaluate, `(async()=>{const {handsPage}=await import('/pages/hands.ts');return handsPage.snapshot.drawing?.${index ? 'mesh' : 'skeleton'}===${expected}})()`);
    };
    await toggle(1, false); assert.equal(sent.at(-1).drawing.mesh, false); assert.equal(sent.at(-1).drawing.skeleton, true);
    await toggle(1, true); assert.equal(sent.at(-1).drawing.mesh, true);
    await toggle(0, false); assert.equal(sent.at(-1).drawing.mesh, true); assert.equal(sent.at(-1).drawing.skeleton, false);
    assert.equal(await evaluate(`localStorage.getItem('xrb.hands.display')`), '["skeleton","mesh"]');
    // Joint axes (like Raw) only changes the viewer: the Display change it fires must not post a drawing update to the running app.
    const sentBeforeAxes = sent.length;
    for (const next of ['[\"mesh\",\"axes\"]', '[\"mesh\"]']) {
      await evaluate(`(() => { const o = document.getElementById('hands-display-options'); o.value = '${next}'; o.dispatchEvent(new Event('change')); })()`);
      await sleep(300);
    }
    assert.equal(sent.length, sentBeforeAxes, 'a viewer-only Display change sends nothing to the running app');
    await evaluate(`(()=>{const e=document.querySelector('[data-field="offsetMm.x"]');e.value='32';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(evaluate, `document.querySelector('#hands-adjustments-root').dataset.dirty==='false' && document.querySelector('#hands-adjustments-root').dataset.saving==='false'`);
    assert.equal(panel.liveHands.envelope.profile.offsetMm.x, 32);
    await evaluate(`(()=>{const e=document.querySelector('#hands-mesh-brightness-range');e.value='.6';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(evaluate, `(async()=>{const {handsPage}=await import('/pages/hands.ts');return handsPage.snapshot.drawing?.meshStyle?.brightness===.6})()`);
    assert.equal(await evaluate(`localStorage.getItem('xrb.hands.meshBrightness')`), '1');
    const beforeDrag = sent.length;
    await evaluate(`(()=>{const e=document.querySelector('#hands-mesh-brightness-range');for(const v of ['.5','.7','.8']){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
    await until(evaluate, `(async()=>{const {handsPage}=await import('/pages/hands.ts');return handsPage.snapshot.drawing?.meshStyle?.brightness===.8})()`);
    assert.equal(sent.length, beforeDrag + 1, 'rapid drawing edits coalesce to the latest value');
    assert.equal(await fs.readFile(path.join(workspace, 'config/hands/profile.json'), 'utf8'), original);
    // Leave an unfinished runtime adjustment and an open color popover across Stop: neither may save into idle state.
    await evaluate(`(()=>{const e=document.querySelector('[data-field="offsetMm.y"]');e.value='77';e.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#hands-mesh-color').click();})()`);
    panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); await panel.stopMesh();
    await until(evaluate, `!document.body.hasAttribute('data-hands-runtime') && document.querySelector('[data-field="sizeFactor"]').value==='1' && document.querySelector('[data-field="offsetMm.y"]').value==='0' && document.querySelector('[data-presets-button]').classList.contains('ds-presets-custom')`);
    assert.equal(await evaluate(`document.querySelector('#hands-view-error').hidden`), true, 'preview remains working');
    assert.equal(await evaluate(`document.querySelector('#hands-provider').disabled`), false);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').disabled`), false);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').getAttribute('aria-label')`), 'Presets: custom values');
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').dataset.tooltip`), 'Custom values');
    assert.equal(await evaluate(`document.querySelector('[data-running-preset-name]')`), null);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').innerHTML`), iconMarkup);
    await settleLayout();
    assert.deepEqual(await tabLayout(), runningLayout, 'stopping changes neither the icon control size nor tab positions');
    assert.equal(await fs.readFile(path.join(workspace, 'config/hands/profile.json'), 'utf8'), original);
    await evaluate(`(()=>{const e=document.querySelector('[data-field="offsetMm.y"]');e.value='5';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(evaluate, `document.querySelector('#hands-adjustments-root').dataset.dirty==='false' && document.querySelector('#hands-adjustments-root').dataset.saving==='false'`);
    assert.equal((await readHandsState(core, workspace)).profile.offsetMm.y, 5, 'idle autosave is unchanged');
    panel.nativeHandPolicy = 'native';
    panel.runHandsDelivery.setLiveHands(new LiveHands(handProfile({ sizeFactor: .8 }), 'a'.repeat(64)), choice,
      { projectId: 'fixture', projectName: 'Example app', presetId, presetName });
    panel.runner.s.phase = 'running'; panel.runner.emit('state', panel.runner.state());
    await until(evaluate, `document.body.hasAttribute('data-hands-runtime') && document.querySelector('[data-presets-button]').disabled`);
    await settleLayout();
    assert.deepEqual(await tabLayout(), runningLayout, 'starting a run preserves the same icon width and tab positions');
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').innerHTML`), iconMarkup);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').dataset.tooltip`), 'Locked while app runs');
  });
});
