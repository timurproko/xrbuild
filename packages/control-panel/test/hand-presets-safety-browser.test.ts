import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { withPostprocessing } from './helpers/postprocessing-browser.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: test.TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'preset-safety' }), workspace = path.join(root, 'workspace');
  const plugin = path.join(workspace, 'plugins/example'); await fs.mkdir(path.join(plugin, 'runtime'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'runtime/sidecar.mjs'), 'throw Error("must never execute")');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Example mesh', type: 'plugin', version: '1.0.0', handMesh: { version: 1, id: 'surface', label: 'Example mesh', program: 'runtime/sidecar.mjs', args: [], settingsVersion: 1,
    settings: [{ key: 'detail', label: 'Detail', type: 'number', default: .6, min: 0, max: 1, step: .01 }] } }));
  const port = await freePort(), app = createServer({ repo: path.resolve(import.meta.dirname, '../../..'), workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, () => app.close());
  const base = `http://127.0.0.1:${port}`;
  const request = async (suffix = '', method = 'GET', body?: unknown) => {
    const response = await fetch(base + '/api/hands' + suffix, { method, headers: { origin: base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json(); assert.equal(response.ok, true, JSON.stringify(data)); return data;
  };
  const mesh = await request('/postprocessing?presetId=default');
  await request('/postprocessing', 'PUT', { presetId: 'default', selected: { owner: 'workspace:example', id: 'surface' }, enabled: true, values: { detail: .8 }, revision: mesh.revision, registryRevision: mesh.registryRevision });
  let list = await request('/presets'); list = await request('/presets', 'POST', { name: 'Named', revision: list.revision });
  return { workspace, base, request, id: list.selected as string };
}
const browserOnly = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };

test('a mesh toggle refuses a deleted-preset read instead of saving its Default fallback', browserOnly, async () => {
  await withPostprocessing(async ({ evaluate }) => {
    await evaluate(`snapshot.presetId='p-deleted';component.refresh(snapshot,{discard:true});const field=root.querySelector('[data-mesh-field="detail"]');field.value='.7';field.dispatchEvent(new Event('input',{bubbles:true}));snapshot.presetId='default';snapshot.revision='b'.repeat(64);const toggle=root.querySelector('[data-mesh-layer-enabled]');toggle.checked=false;toggle.dispatchEvent(new Event('change',{bubbles:true}));`);
    for (let i = 0; i < 100 && !await evaluate(`document.querySelector('[data-toast-id="hands-postprocessing"]:not([data-leaving]) .ds-toast-text')?.textContent.includes('deleted')`); i++) await sleep(10);
    assert.deepEqual(await evaluate('requests'), []);
    assert.match(await evaluate(`document.querySelector('[data-toast-id="hands-postprocessing"]:not([data-leaving]) .ds-toast-text')?.textContent`), /deleted/);
    assert.equal(await evaluate(`root.querySelector('[data-mesh-layer-enabled]').checked`), true);
  });
});

for (const timing of ['before-read', 'after-read']) test(`deleting a preset ${timing} cannot redirect a mesh toggle into Default`, browserOnly, async t => {
  const f = await fixture(t);
  const mesh = await f.request('/postprocessing?presetId=' + f.id);
  await f.request('/postprocessing', 'PUT', { presetId: f.id, selected: mesh.choice.selected, enabled: true, values: { detail: .65 }, revision: mesh.revision, registryRevision: mesh.registryRevision });
  await withBrowser(async ({ navigate, evaluate }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await navigate(f.base + '/hands/', `!!document.querySelector('[data-mesh-field="detail"]') && !!document.querySelector('[data-field="sizeFactor"]')?.value`);
    await evaluate(`document.querySelector('[data-tab="post"]').click();const field=document.querySelector('[data-mesh-field="detail"]');field.value='.7';field.dispatchEvent(new Event('input',{bubbles:true}));window.meshWrites=[];window.meshReadReady=false;window.meshReadGate=new Promise(resolve=>window.releaseMeshRead=resolve);window.savedFetch=fetch;window.fetch=async(url,options={})=>{if(url==='/api/hands/postprocessing'&&options.method==='PUT')meshWrites.push(JSON.parse(options.body));const response=await savedFetch(url,options);if(${JSON.stringify(timing)}==='after-read' && String(url).includes('/api/hands/postprocessing?presetId=${f.id}') && !window.meshReadReady){window.meshReadReady=true;await meshReadGate;}if(url==='/api/hands'&&options.method==='GET'&&(await response.clone().json()).presetId==='default')window.polledDefault=true;return response;};`);
    if (timing === 'after-read') {
      await evaluate(`const toggle=document.querySelector('[data-mesh-layer-enabled]');toggle.checked=false;toggle.dispatchEvent(new Event('change',{bubbles:true}));`);
      await wait('window.meshReadReady');
    }
    const list = await f.request('/presets'); await f.request('/presets/' + f.id, 'DELETE', { revision: list.revision });
    // Deleting the selected preset copies its saved values to Custom. The stale toggle and the unsaved detail must not follow it.
    const savedAfterDelete = await fs.readFile(path.join(f.workspace, 'config/hands/profile.json'));
    if (timing === 'before-read') {
      await wait('window.polledDefault');
      await evaluate(`const toggle=document.querySelector('[data-mesh-layer-enabled]');toggle.checked=false;toggle.dispatchEvent(new Event('change',{bubbles:true}));`);
    } else await evaluate('window.releaseMeshRead()');
    await wait(`document.querySelector('[data-toast-id="hands-postprocessing"]:not([data-leaving]) .ds-toast-text')?.textContent.includes('deleted')`);
    const writes = await evaluate('window.meshWrites');
    assert.deepEqual(writes.map((body: { presetId: string }) => body.presetId), timing === 'before-read' ? [] : [f.id]);
    assert.deepEqual(await fs.readFile(path.join(f.workspace, 'config/hands/profile.json')), savedAfterDelete);
    const current = await f.request('/postprocessing?presetId=default'); assert.equal(current.choice.enabled, true); assert.equal(current.choice.settings['workspace:example/surface'].values.detail, .65);
    assert.equal(await evaluate(`document.querySelector('[data-mesh-layer-enabled]').checked`), true);
  });
});

test('one reset restores adjustment and mesh defaults in Custom without changing the saved preset', browserOnly, async t => {
  const f = await fixture(t);
  const state = await f.request('?presetId=' + f.id);
  await f.request('/apply', 'POST', { presetId: f.id, profile: { ...state.profile, sizeFactor: 1.2, offsetMm: { x: 20, y: 0, z: 0 }, appearance: { ...state.profile.appearance, opacity: .7 } }, revision: state.revision, registryRevision: state.registryRevision });
  await withBrowser(async ({ navigate, evaluate }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await navigate(f.base + '/hands/', `document.querySelector('[data-field="sizeFactor"]')?.value==='1.2' && !!document.querySelector('[data-mesh-field="detail"]')`);
    await evaluate(`window.resetWrites=[];window.activeWrites=0;window.maximumWrites=0;window.resetGate=new Promise(resolve=>window.releaseReset=resolve);window.savedFetch=fetch;window.fetch=async(url,options={})=>{const write=options.method==='POST'&&url==='/api/hands/apply'||options.method==='PUT'&&url==='/api/hands/postprocessing';if(!write)return savedFetch(url,options);resetWrites.push({url,body:JSON.parse(options.body)});maximumWrites=Math.max(maximumWrites,++activeWrites);try{if(url==='/api/hands/apply')await resetGate;const response=await savedFetch(url,options);if(url==='/api/hands/apply')window.adjustmentRevision=(await response.clone().json()).revision;return response;}finally{activeWrites--;}};document.querySelector('[data-presets-button]').click();`);
    await wait(`!document.querySelector('.hands-presets-menu').hidden`);
    await evaluate(`document.querySelector('[data-preset-reset]').click()`);
    await wait('window.resetWrites.length===1');
    assert.deepEqual(await evaluate('window.resetWrites.map(write=>write.url)'), ['/api/hands/apply']);
    assert.equal(await evaluate(`document.querySelector('[data-presets-button]').disabled`), true, 'reset waits for the editor drains');
    await evaluate('window.releaseReset()');
    await wait(`!document.querySelector('[data-presets-button]').disabled && document.getElementById('hands-adjustments-root').dataset.dirty==='false' && document.getElementById('hands-postprocessing-root').dataset.dirty==='false'`);
    assert.equal(await evaluate('window.maximumWrites'), 1);
    const writes = await evaluate('window.resetWrites'); assert.deepEqual(writes.map((write: { url: string }) => write.url), ['/api/hands/apply', '/api/hands/postprocessing']);
    assert.deepEqual(writes.map((write: { body: { presetId: string } }) => write.body.presetId), [f.id, 'default']);
    assert.equal(writes[1].body.revision, await evaluate('window.adjustmentRevision'), 'mesh uses the Custom revision saved by the adjustment reset');
    const adjusted = await f.request('?presetId=default'), mesh = await f.request('/postprocessing?presetId=default');
    assert.equal(adjusted.profile.sizeFactor, 1); assert.equal(adjusted.profile.offsetMm.x, 0); assert.equal(adjusted.profile.appearance.opacity, adjusted.appearanceDefaults.opacity);
    assert.deepEqual(mesh.choice.selected, { owner: 'workspace:example', id: 'surface' }); assert.equal(mesh.choice.enabled, true); assert.equal(mesh.choice.settings['workspace:example/surface'].values.detail, .6);
    assert.equal((await f.request('/presets')).selected, 'default');
    assert.equal(await evaluate(`document.querySelector('[data-field="sizeFactor"]').value`), '1');
    assert.equal(await evaluate(`document.querySelector('[data-toast-id="hands-postprocessing"]:not([data-leaving])')`), null);
    assert.deepEqual((await f.request('?presetId=' + f.id)).profile, { ...state.profile, sizeFactor: 1.2, offsetMm: { x: 20, y: 0, z: 0 }, appearance: { ...state.profile.appearance, opacity: .7 } });
    assert.equal((await f.request('/postprocessing?presetId=' + f.id)).choice.settings['workspace:example/surface'].values.detail, .8);
  });
});
