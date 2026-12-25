import test from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { runSettingsClient, storeDebugLayouts } from './run-settings.client.ts';
import { DebugOverlay, overlayColumns, type DebugOverlayConfig, type DebugOverlayOptions, type OverlayMount } from '@app/runtime/core';
import { liveOverlayEndpoint, watchLiveOverlay, liveOverlayPresets } from '@app/runtime/testing';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
const config = (name: string): DebugOverlayConfig => ({ shortcut:'Ctrl+KeyD', module:'http://127.0.0.1:5182/debug/tools/cards.mjs', charts:'http://127.0.0.1:5182/charts/index.js', preset:{name,cards:[name === 'Cameras' ? 'core.cameras' : 'core.frame']} });
const href = 'http://127.0.0.1:5173/?app-panel=http%3A%2F%2F127.0.0.1%3A5182%2F&app-project=sample&app-hand-profile-run=secret';
const channel = 'ws://127.0.0.1:4567/';
const pause = (ms=10) => new Promise(resolve=>setTimeout(resolve,ms));

test('overlay block columns remain stable for sparse presets and fit each eye viewport', () => {
  assert.equal(overlayColumns(1920),4);assert.equal(overlayColumns(960),3);assert.equal(overlayColumns(500),1);
  assert.equal(overlayColumns(1920,1.25),4);assert.equal(overlayColumns(1920,1,'left'),1);
});

test('live overlay endpoints require managed run authority, never offline/browser-preview authority', () => {
  const endpoint=liveOverlayEndpoint(href,channel)!;
  assert.equal(endpoint.pathname,'/api/debug/overlay'); assert.equal(endpoint.searchParams.get('run'),'secret'); assert.equal(endpoint.searchParams.get('channel'),channel);
  for(const page of ['https://example.com/', 'file:///app/index.html', href.replace('app-hand-profile-run=secret',''), href.replace('127.0.0.1%3A5182','example.com%3A5182')]) assert.equal(liveOverlayEndpoint(page,channel),null);
  assert.equal(liveOverlayEndpoint(href,'wss://example.com/'),null);
});

test('explicit live config switches visible overlays and rejects stale asynchronous mounts', async () => {
  const pending: Array<{ config: DebugOverlayConfig; resolve(mount:OverlayMount):void }> = [], disposed:string[]=[];
  const overlay=new DebugOverlay(config('Performance'),channel,false, next=>new Promise(resolve=>pending.push({config:next,resolve})));
  const first=overlay.setVisible(true), second=overlay.setConfig(config('Cameras'));
  assert.deepEqual(pending.map(p=>p.config.preset.name),['Performance','Cameras']);
  pending[1].resolve({rebuild(){},dispose(){disposed.push('Cameras')}});await second;
  pending[0].resolve({rebuild(){assert.fail('stale mount rebuilt')},dispose(){disposed.push('Performance')}});await first;
  assert.deepEqual(disposed,['Performance']);
  await overlay.setConfig(null);assert.deepEqual(disposed,['Performance','Cameras']);
  await overlay.setConfig(config('Performance'));assert.equal(pending.length,2,'availability does not show the overlay');
  const enabled=overlay.setVisible(true);
  pending[2].resolve({rebuild(){},dispose(){disposed.push('Enabled')}});await enabled;
  overlay.dispose();assert.equal(disposed.at(-1),'Enabled');
});

test('availability remains hidden until a shortcut and native visibility stays synchronized across Off/On',async()=>{
  let mounted=0;const overlay=new DebugOverlay({...config('Off'),available:false},channel,false,async()=>{mounted++;return{rebuild(){},dispose(){}}});
  await overlay.hostVisible(false);await overlay.setConfig(config('Performance'));assert.equal(mounted,0);
  await overlay.hostVisible(true);assert.equal(mounted,1);
  await overlay.setConfig(null);await overlay.setConfig(config('Cameras'));assert.equal(mounted,1,'availability is not a show action');
  await overlay.hostVisible(false);assert.equal(mounted,2,'first shortcut shows the overlay even if the host had retained its old visibility');
  await overlay.hostVisible(false);assert.equal(mounted,2,'duplicate retained state is not another toggle');
  overlay.dispose();
});

test('live polling applies explicit changes once, supports Off and disposes without another request', async () => {
  let calls=0;const applied:Array<string|null>=[];
  const messages=[{revision:0},{revision:1,config:config('Cameras')},{revision:1,config:config('Cameras')},{revision:2,config:null}];
  const stop=watchLiveOverlay({href,channelUrl:channel,intervalMs:1,fetch:async()=>new Response(JSON.stringify(messages[Math.min(calls++,messages.length-1)])),apply:next=>{applied.push(next?.preset.name??null)}});
  for(let i=0;i<100&&applied.length<2;i++)await pause(5);
  stop();const count=calls;await pause();assert.deepEqual(applied,['Cameras',null]);assert.equal(calls,count);
  let offlineCalls=0;const dispose=watchLiveOverlay({href:'file:///app/index.html',channelUrl:channel,fetch:async()=>{offlineCalls++;throw new Error('offline')},apply(){assert.fail('offline update')}});await pause();dispose();assert.equal(offlineCalls,0);
});

// Intent, as requested: overlay settings changed in Debug (Position, Bar position, Size, Opacity, Shortcut) apply at once
// to an app that is running, with no restart.
test('live polling hands a running app the shared overlay options once per change, also without a live preset choice', async () => {
  const first = { overlay: { position: 'bottom', align: 'center', toolbar: 'top', opacity: .6, size: 'medium' }, shortcut: 'Ctrl+KeyD' };
  const second = { overlay: { position: 'top', align: 'left', toolbar: 'bottom', opacity: .9, size: 'small' }, shortcut: 'Ctrl+KeyF' };
  const messages = [{ revision: 0, options: first }, { revision: 0, options: first }, { revision: 0, options: { ...second, overlay: { ...second.overlay, toolbar: 'left' } } },
    { revision: 0, options: second }, { revision: 1, config: config('Cameras'), options: second }];
  let calls = 0; const shared: unknown[] = [], applied: string[] = [];
  const stop = watchLiveOverlay({ href, channelUrl: channel, intervalMs: 1, fetch: async () => new Response(JSON.stringify(messages[Math.min(calls++, messages.length - 1)])),
    apply: next => { applied.push(next!.preset.name!); }, options: next => { shared.push(next); } });
  for (let i = 0; i < 200 && applied.length < 1; i++) await pause(5);
  stop();
  assert.deepEqual(shared, [first, second], 'a repeated reading and an invalid Bar position change nothing');
  assert.deepEqual(applied, ['Cameras'], 'a preset choice still arrives beside the options');
});

test('shared options redraw a shown overlay in place, replacing only the in-app choices the panel changed, and rebind its shortcut', async () => {
  const start: DebugOverlayOptions = { position: 'bottom', align: 'center', toolbar: 'top', opacity: .6, size: 'medium' };
  const drawn: DebugOverlayOptions[] = []; let mounts = 0, edit: ((options: DebugOverlayOptions) => void) | undefined;
  const overlay = new DebugOverlay({ ...config('Performance'), preset: { ...config('Performance').preset, overlay: start } }, channel, false, async (_next, _url, _stereo, onOptions) => {
    mounts++; edit = onOptions; return { rebuild() {}, dispose() {}, setOptions(options) { drawn.push(options); } };
  });
  await overlay.setVisible(true);
  edit!({ ...start, opacity: .25 });
  overlay.setOptions({ overlay: { position: 'top', align: 'left', toolbar: 'bottom', opacity: .6, size: 'small' }, shortcut: 'Ctrl+KeyF' });
  assert.deepEqual(drawn, [{ position: 'top', align: 'left', toolbar: 'bottom', opacity: .25, size: 'small' }], 'the in-app opacity stays: the panel left opacity alone');
  overlay.setOptions({ overlay: { position: 'top', align: 'left', toolbar: 'bottom', opacity: .6, size: 'small' }, shortcut: 'Ctrl+KeyF' });
  assert.equal(drawn.length, 1, 'the same options again draw nothing');
  overlay.setOptions({ overlay: { position: 'top', align: 'left', toolbar: 'bottom', opacity: .9, size: 'small' }, shortcut: 'Ctrl+KeyF' });
  assert.equal(drawn[1].opacity, .9, 'an opacity chosen in the panel replaces the in-app one');
  assert.equal(mounts, 1, 'the cards stay mounted');
  const key = (code: string) => ({ code, ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, repeat: false, preventDefault() {}, stopImmediatePropagation() {} }) as unknown as KeyboardEvent;
  assert.equal(overlay.handleShortcut(key('KeyD')), null, 'the old shortcut no longer hides the overlay');
  await overlay.handleShortcut(key('KeyF')); assert.equal(overlay.shown, false, 'the new shortcut hides it');
  overlay.dispose();
});

test('a running app reads Debug writes at once, and only a host that reports its shortcut is sent the new one', async t => {
  const root = await temporaryDirectory(t, { prefix: 'live-options' }), port = await freePort();
  const server = await createServer({ repo: REPO, workspace: root, projects: root, port, nativeProviders: async () => ({ displays: [{ name: 'desktop', kind: 'display', title: 'Desktop', builtin: true }], inputs: [], platforms: [] }) });
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening');
  onTeardown(t, () => server.close());
  const base = `http://127.0.0.1:${port}`, runner = server.panel.runner as any, original = runner.state.bind(runner), writes: string[] = [];
  const run = { ...original(), phase: 'running' as const, projectId: 'sample', channelUrl: channel, startedMs: 123, pid: null };
  runner.state = () => run; t.after(() => { runner.state = original; });
  server.panel.componentSettingsScope = params => params.get('project') === run.projectId && params.get('run') === 'secret';
  runner.s = { ...runner.s, phase: 'running', status: { debugShortcut: 'Ctrl+KeyD' } };
  runner.host = { stdin: { writable: true, write: (text: string) => { writes.push(text); } } };
  t.after(() => { runner.host = null; runner.s = { ...runner.s, phase: 'idle', status: null }; });
  await storeDebugLayouts(root);
  const url = base + '/api/debug/overlay?project=sample&run=secret&channel=' + encodeURIComponent(channel);
  const shared = async () => (await (await fetch(url)).json()).options;
  const write = (method: string, address: string, body: unknown) => fetch(base + address, { method, headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const store = await (await fetch(base + '/api/debug/presets')).json();
  assert.deepEqual(await shared(), { overlay: store.document.overlay, shortcut: 'Ctrl+KeyD' });
  const overlay = { position: 'top', align: 'left', toolbar: 'bottom', opacity: .9, size: 'small' };
  assert.equal((await write('PUT', '/api/debug/presets', { revision: store.revision, document: { ...store.document, overlay } })).status, 200);
  assert.deepEqual((await shared()).overlay, overlay, 'the next reading has the saved options, not a cached one');
  const { revision } = await (await fetch(base + '/api/debug/shortcut')).json();
  assert.equal((await write('PUT', '/api/debug/shortcut', { shortcut: 'Alt+Shift+F2', revision })).status, 200);
  assert.equal((await shared()).shortcut, 'Alt+Shift+F2');
  for (let i = 0; i < 100 && !writes.length; i++) await pause();
  assert.deepEqual(writes, ['kAlt+Shift+F2\n']);
  // An older host reads each character of the pipe as a command, and the digits of F12 would switch Sync render with tracking.
  runner.s = { ...runner.s, status: {} };
  const next = await (await fetch(base + '/api/debug/shortcut')).json();
  assert.equal((await write('PUT', '/api/debug/shortcut', { shortcut: 'F12', revision: next.revision })).status, 200);
  await pause(50);
  assert.deepEqual(writes, ['kAlt+Shift+F2\n']);
});

// Intent, as requested: a preset changed and saved on the Debug page shows at once in the app running from XR Build, without a
// restart. Each run's live revision rises by one per change it is given, so a following change proves the saves between gave none.
test('a saved preset the running app shows reaches it at once, and other saves leave its cards alone', async t => {
  const root = await temporaryDirectory(t, { prefix: 'live-saves' }), port = await freePort();
  const server = await createServer({ repo: REPO, workspace: root, projects: root, port, nativeProviders: async () => ({ displays: [{ name: 'desktop', kind: 'display', title: 'Desktop', builtin: true }], inputs: [], platforms: [] }) });
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening');
  onTeardown(t, () => server.close());
  const base = `http://127.0.0.1:${port}`, runner = server.panel.runner as any, original = runner.state.bind(runner);
  let run = { ...original(), phase: 'running' as const, projectId: 'sample', channelUrl: channel, startedMs: 123, pid: null, debugLayoutIds: ['performance'] };
  runner.state = () => run; t.after(() => { runner.state = original; });
  server.panel.componentSettingsScope = params => params.get('project') === run.projectId && params.get('run') === 'secret';
  await storeDebugLayouts(root, [{ id: 'half', name: 'Half', cards: Array.from({ length: 32 }, (_, index) => ({ id: `w${index}`, topic: 'core.frame' })) }]);
  const applied: Array<DebugOverlayConfig | null> = [], page = `http://127.0.0.1:5173/?app-panel=${encodeURIComponent(base + '/')}&app-project=sample&app-hand-profile-run=secret`;
  const unwatch = watchLiveOverlay({ href: page, channelUrl: channel, intervalMs: 5, apply: next => { applied.push(next); } }); t.after(unwatch);
  const until = async (count: number) => { for (let i = 0; i < 200 && applied.length < count; i++) await pause(); assert.equal(applied.length, count); };
  const topics = (config: DebugOverlayConfig | null) => config?.preset.cards.map(card => typeof card === 'string' ? card : card.topic);
  const url = base + '/api/debug/overlay?project=sample&run=secret&channel=' + encodeURIComponent(channel), live = async () => (await fetch(url)).json();
  let store = await (await fetch(base + '/api/debug/presets')).json();
  const save = async (edit: (document: any) => void) => {
    const document = structuredClone(store.document); edit(document);
    const response = await fetch(base + '/api/debug/presets', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: store.revision, document }) });
    assert.equal(response.status, 200); store = await response.json();
  };
  const cards = (id: string, next: unknown[]) => (document: any) => { document.presets.find((preset: { id: string }) => preset.id === id).cards = next; };

  // Renderer removed from Performance, which the run started with, and saved.
  await save(cards('performance', ['core.frame', 'core.session', 'core.machine']));
  await until(1);
  assert.deepEqual(topics(applied[0]), ['core.frame', 'core.session', 'core.machine']);
  const { revision } = await live();
  // Another preset, the board's unsaved Custom values, and the overlay options alone, which redraw the shown cards in place.
  await save(cards('cameras', ['core.cameras']));
  await save(document => { document.custom = { cards: ['core.system'] }; });
  await save(document => { document.overlay = { ...document.overlay, opacity: .5 }; });
  await save(cards('performance', ['core.machine', 'core.frame']));
  await until(2);
  assert.deepEqual(topics(applied[1]), ['core.machine', 'core.frame']);
  assert.equal((await live()).revision, revision + 1, 'only the last save changed the cards the run shows');

  // A run started with the overlay off: a save gives it no overlay; the panel's choice for it later is its next revision.
  run = { ...run, startedMs: 124, debugLayoutIds: [] };
  await save(cards('performance', ['core.session']));
  const chosen = await fetch(base + '/api/debug/overlay', { method: 'POST', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ projectId: 'sample', channelUrl: channel, startedMs: 124, layoutIds: ['performance'] }) });
  assert.equal(chosen.status, 200);
  assert.equal((await chosen.json()).revision, revision + 2, 'the save gave the run that showed no overlay nothing');
  await until(3);
  assert.deepEqual(topics(applied[2]), ['core.session']);

  // Past the 64-card limit a run keeps what it shows; a save back under it is its next revision.
  run = { ...run, startedMs: 125, debugLayoutIds: ['half', 'performance'] };
  await save(cards('performance', Array.from({ length: 33 }, (_, index) => ({ id: `m${index}`, topic: 'core.machine' }))));
  await save(cards('performance', ['core.renderer']));
  await until(4);
  assert.deepEqual(topics(applied[3]), ['core.renderer', ...Array(32).fill('core.frame')], 'library order: Performance, then Half');
  assert.equal((await live()).revision, revision + 3, 'the save past the limit gave the run nothing');
});

test('runtime preset controls use bounded authenticated reads and never change shared selection',async()=>{
  const calls:URL[]=[],applied:string[]=[];
  const controls=liveOverlayPresets({href,channelUrl:channel,apply:next=>{applied.push(next.preset.name!)},fetch:async url=>{const u=new URL(String(url));calls.push(u);return new Response(JSON.stringify(u.searchParams.has('presets')?{presets:[{id:'cameras',name:'Cameras'}]}:{config:config('Cameras')}));}})!;
  assert.deepEqual(await controls.list(),[{id:'cameras',name:'Cameras'}]);await controls.select('cameras');assert.deepEqual(applied,['Cameras']);
  for(const u of calls){assert.equal(u.searchParams.get('run'),'secret');assert.equal(u.searchParams.get('channel'),channel);}
  controls.dispose();await assert.rejects(controls.list(),/closed/);assert.equal(calls.length,2);
  assert.equal(liveOverlayPresets({href:'file:///app/index.html',channelUrl:channel,apply(){assert.fail()}}),null);
});

test('toolbar preset races keep the newest choice, and live placement survives preset replacement',async()=>{
  const responses:Array<(response:Response)=>void>=[],applied:string[]=[];
  const controls=liveOverlayPresets({href,channelUrl:channel,apply:next=>{applied.push(next.preset.name!)},fetch:()=>new Promise(resolve=>responses.push(resolve))})!;
  const older=controls.select('performance'),newer=controls.select('cameras');
  responses[1](new Response(JSON.stringify({config:config('Cameras')})));await newer;
  responses[0](new Response(JSON.stringify({config:config('Performance')})));await older;assert.deepEqual(applied,['Cameras']);controls.dispose();
  let edit:((options:{position:string;size:string;opacity:number})=>void)|undefined;const snapshots:DebugOverlayConfig[]=[];
  const overlay=new DebugOverlay(config('Performance'),channel,false,async(next,_url,_stereo,onOptions)=>{snapshots.push(next);edit=onOptions;return{rebuild(){},dispose(){}}});
  await overlay.setVisible(true);edit!({position:'center',size:'small',opacity:.23});await overlay.setConfig(config('Cameras'));
  assert.deepEqual(snapshots[1].preset.overlay,{position:'center',size:'small',opacity:.23});overlay.dispose();
});

test('managed overlay selection is run-scoped, revisioned and cannot mutate another or replaced app run', async t => {
  const root=await temporaryDirectory(t,{prefix:'live-overlay'}),port=await freePort();
  const server=await createServer({repo:REPO,workspace:root,projects:root,port,nativeProviders:async()=>({displays:[{name:'desktop',kind:'display',title:'Desktop',builtin:true}],inputs:[],platforms:[]})});
  server.server.listen(port,'127.0.0.1'); await once(server.server,'listening');
  onTeardown(t,()=>server.close());
  const base=`http://127.0.0.1:${port}`,original=server.panel.runner.state.bind(server.panel.runner),initial=original();
  let run={...initial,phase:'running' as const,projectId:'sample',channelUrl:channel,startedMs:123,pid:null};
  server.panel.runner.state=()=>run;
  server.panel.componentSettingsScope=params=>params.get('project')===run.projectId&&params.get('run')==='secret';
  t.after(()=>{server.panel.runner.state=original});
  await storeDebugLayouts(root);
  const select=async(overrides:Record<string,unknown>={})=>fetch(base+'/api/debug/overlay',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({projectId:'sample',channelUrl:channel,startedMs:123,layoutIds:['cameras'],...overrides})});
  assert.equal((await select({projectId:'other'})).status,409);
  assert.equal((await select({startedMs:122})).status,409);
  const url=base+'/api/debug/overlay?project=sample&run=secret&channel='+encodeURIComponent(channel);
  const listed=async()=>(await(await fetch(url+'&presets=1',{headers:{Origin:'https://app.local'}})).json()).presets.map((p:{id:string})=>p.id);
  // Intent, as requested: the app's toolbar offers only the presets the run shows, never the whole library: the ones the run
  // started with, then the ones the panel picks for it.
  run={...run,debugLayoutIds:['performance']};
  assert.deepEqual(await listed(),['performance'],'the presets the run started with');
  assert.equal((await fetch(url+'&preset=cameras')).status,404,'a preset the run does not show cannot be read');
  const good=await select();assert.equal(good.status,200);
  const state=await(await fetch(url,{headers:{Origin:'https://app.local'}})).json();assert.equal(state.config.preset.id,'cameras');
  assert.equal((await fetch(url,{headers:{Origin:'https://app.local'}})).headers.get('access-control-allow-origin'),'https://app.local');
  assert.equal((await fetch(url.replace('secret','wrong'))).status,404);
  assert.equal((await fetch(url.replace('secret','wrong')+'&presets=1')).status,404);
  assert.deepEqual(await listed(),['cameras'],'the panel\'s live choice replaces the launch presets');
  assert.equal((await fetch(url+'&preset=performance')).status,404,'a launch preset the panel dropped cannot be read');
  assert.equal((await select({layoutIds:['cameras','performance']})).status,200);
  assert.deepEqual(await listed(),['performance','cameras'],'both live presets, in library order');
  const shown=await(await fetch(url)).json();
  const alternate=await(await fetch(url+'&preset=performance',{headers:{Origin:'https://app.local'}})).json();assert.equal(alternate.config.preset.id,'performance');
  assert.deepEqual(await(await fetch(url)).json(),shown,'reading a local toolbar preset does not mutate the panel override');
  assert.equal((await fetch(url+'&preset=missing')).status,404);
  assert.equal((await fetch(url.replace(encodeURIComponent(channel),encodeURIComponent('ws://127.0.0.1:1/')))).status,404);
  assert.equal((await select({layoutIds:[]})).status,200);assert.equal((await(await fetch(url)).json()).config,null);
  run={...run,startedMs:124};const {options:_shared,...ended}=await(await fetch(url)).json();assert.deepEqual(ended,{revision:0});
  assert.equal((await select()).status,409);
  assert.equal(server.panel.jobs.list().length,0);
});

test('several layouts reach a running app together; too many cards change nothing, and what was saved is what the next run uses', async t => {
  const root = await temporaryDirectory(t, { prefix: 'live-layouts' }), core = path.join(root, 'core'), workspace = path.join(root, 'user'), port = await freePort();
  const write = async (file: string, data: string) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert fixture'); await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(core, 'embedded/plugins/debug'), { recursive: true });
  for (const id of ['sample', 'other']) { await write(path.join(workspace, 'projects/unsorted', id, 'xrb-project.json'), JSON.stringify({ name: id, kind: 'app', entry: 'dist', inputs: [] })); await write(path.join(workspace, 'projects/unsorted', id, 'dist/index.html'), '<html><head></head><body></body></html>'); }
  const layout = (id: string, count: number) => ({ id, name: id, cards: Array.from({ length: count }, (_, index) => ({ id: `w${index}`, topic: 'core.frame' })) });
  await storeDebugLayouts(workspace, [layout('half', 32), layout('rest', 32), layout('much', 33), layout('many', 33)]);
  const server = createServer({ repo: core, workspace, port }), panel = server.panel as any, configs: any[] = [];
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const launch = async (request: any) => { configs.push(JSON.parse(await fs.readFile(request.hostArgs.find((a: string) => a.startsWith('--config=')).slice(9), 'utf8'))); panel.runner.s = { ...panel.runner.s, phase: 'running', projectId: request.projectId, debugLayoutIds: request.debugLayoutIds, channelUrl: channel, startedMs: Date.now() + configs.length, pid: null }; };
  panel.runner.start = launch; const stop = () => { panel.runner.s = { ...panel.runner.s, phase: 'idle', projectId: null, startedMs: null, channelUrl: null }; panel.runner.emit('state', panel.runner.state()); };
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening'); onTeardown(t, async () => { stop(); await server.close(); });
  const client = runSettingsClient(server.url), second = runSettingsClient(server.url);
  await client.choose('sample', { debug: { layoutIds: ['half'] } }); await client.overlay('sample', true); const before = await client.view('sample');
  assert.equal((await client.act('sample', 'run', { mode: 'built' })).status, 200); assert.equal(configs[0].debug.preset.cards.length, 32);
  panel.componentSettingsScope = (params: URLSearchParams) => params.get('project') === panel.runner.state().projectId && params.get('run') === 'secret';
  const live = (layoutIds: unknown, more: object = {}) => client.request('POST', '/api/debug/overlay', { projectId: 'sample', channelUrl: channel, startedMs: panel.runner.state().startedMs, layoutIds, ...more });
  const applied: Array<DebugOverlayConfig | null> = [], page = `http://127.0.0.1:5173/?app-panel=${encodeURIComponent(server.url)}&app-project=sample&app-hand-profile-run=secret`;
  const unwatch = watchLiveOverlay({ href: page, channelUrl: channel, intervalMs: 5, apply: next => { applied.push(next); } }); t.after(unwatch);
  const until = async (count: number) => { for (let i = 0; i < 200 && applied.length < count; i++) await pause(); assert.equal(applied.length, count); };
  assert.equal((await live(['rest', 'half'])).status, 200); await until(1); assert.deepEqual([applied[0]!.preset.cards.length, (applied[0]!.preset.cards[0] as any).id, (applied[0]!.preset.cards[63] as any).id], [64, 'half.w0', 'rest.w31']);
  const url = new URL('/api/debug/overlay?project=sample&run=secret&channel=' + encodeURIComponent(channel), server.url), current = async () => (await fetch(url)).json(), good = await current();
  for (const [ids, count] of [[['half', 'much'], 65], [['much', 'many'], 66]] as const) { const refused = await live(ids); assert.equal(refused.status, 409); assert.deepEqual(refused.json.details, { reason: 'debug-card-limit', count, limit: 64 }); assert.deepEqual(await current(), good, 'the last overlay stays'); }
  for (const bad of ['half', ['half', 'half'], ['Bad Id'], [3], Array.from({ length: 65 }, (_, index) => `x${index}`)]) assert.equal((await live(bad)).status, 400);
  assert.equal((await live(['half'], { projectId: 'other' })).status, 409); await pause(30); assert.equal(applied.length, 1);
  assert.equal((await live(['much'])).status, 200); await until(2); assert.equal(applied[1]!.preset.cards.length, 33); assert.equal((await live([])).status, 200); await until(3); assert.equal(applied[2], null);
  assert.deepEqual(await second.view('sample'), before, 'a running app\'s changes are saved nowhere');
  // An edit still on its way when the run ends reaches neither the ended run nor the next one.
  const composed = panel.debugTools.composed.bind(panel.debugTools), startedMs = panel.runner.state().startedMs; let release!: () => void, asked!: () => void; const gate = new Promise<void>(resolve => { release = resolve; }), reached = new Promise<void>(resolve => { asked = resolve; });
  panel.debugTools.composed = async (...args: unknown[]) => { asked(); await gate; return composed(...args); };
  const late = live(['half']); await reached; stop(); assert.equal((await client.act('sample', 'run', { mode: 'built' })).status, 200); release(); assert.equal((await late).status, 409); panel.debugTools.composed = composed;
  const { options: _shared, ...next } = await current(); assert.notEqual(panel.runner.state().startedMs, startedMs); assert.deepEqual(next, { revision: 0 }); assert.equal(configs[1].debug.preset.cards.length, 32, 'the next run shows the saved overlay again');
  // Switched off while idle by one client: off for every client and the next run, with the layouts kept.
  stop(); await second.overlay('sample', false); assert.deepEqual([(await client.view('sample')).debugOverlayEnabled, (await client.view('sample')).values.debug.layoutIds], [false, ['half']]);
  assert.equal((await client.act('sample', 'run', { mode: 'built' })).status, 200); assert.equal(configs[2].debug.available, false);
});
