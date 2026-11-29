import test from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { DebugOverlay, overlayColumns, type DebugOverlayConfig, type OverlayMount } from '../../runtime/src/debug-overlay.ts';
import { liveOverlayEndpoint, watchLiveOverlay, liveOverlayPresets } from '../../runtime/src/debug-overlay-live.ts';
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
  const root=await fs.mkdtemp(path.join(REPO,'.artifacts','live-overlay-')),port=await freePort();
  const server=await createServer({repo:REPO,workspace:root,projects:root,port,nativeProviders:async()=>({displays:[{name:'desktop',kind:'display',title:'Desktop',builtin:true}],inputs:[],platforms:[]})});
  server.server.listen(port,'127.0.0.1'); await once(server.server,'listening');
  t.after(async()=>{await server.close();await fs.rm(root,{recursive:true,force:true})});
  const base=`http://127.0.0.1:${port}`,original=server.panel.runner.state.bind(server.panel.runner),initial=original();
  let run={...initial,phase:'running' as const,projectId:'sample',channelUrl:channel,startedMs:123,pid:null};
  server.panel.runner.state=()=>run;
  server.panel.componentSettingsScope=params=>params.get('project')===run.projectId&&params.get('run')==='secret';
  t.after(()=>{server.panel.runner.state=original});
  const select=async(overrides:Record<string,unknown>={})=>fetch(base+'/api/debug/overlay',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({projectId:'sample',channelUrl:channel,startedMs:123,preset:'cameras',...overrides})});
  assert.equal((await select({projectId:'other'})).status,409);
  assert.equal((await select({startedMs:122})).status,409);
  const good=await select();assert.equal(good.status,200);
  const url=base+'/api/debug/overlay?project=sample&run=secret&channel='+encodeURIComponent(channel);
  const state=await(await fetch(url,{headers:{Origin:'https://app.local'}})).json();assert.equal(state.config.preset.id,'cameras');
  assert.equal((await fetch(url,{headers:{Origin:'https://app.local'}})).headers.get('access-control-allow-origin'),'https://app.local');
  assert.equal((await fetch(url.replace('secret','wrong'))).status,404);
  assert.equal((await fetch(url.replace('secret','wrong')+'&presets=1')).status,404);
  const choices=await(await fetch(url+'&presets=1',{headers:{Origin:'https://app.local'}})).json();assert.ok(choices.presets.some((p:{id:string})=>p.id==='performance'));
  const alternate=await(await fetch(url+'&preset=performance',{headers:{Origin:'https://app.local'}})).json();assert.equal(alternate.config.preset.id,'performance');
  assert.equal((await(await fetch(url)).json()).config.preset.id,'cameras','reading a local toolbar preset does not mutate the panel override');
  assert.equal((await fetch(url+'&preset=missing')).status,404);
  assert.equal((await fetch(url.replace(encodeURIComponent(channel),encodeURIComponent('ws://127.0.0.1:1/')))).status,404);
  assert.equal((await select({preset:'none'})).status,200);assert.equal((await(await fetch(url)).json()).config,null);
  run={...run,startedMs:124};assert.deepEqual(await(await fetch(url)).json(),{revision:0});
  assert.equal((await select()).status,409);
  assert.equal(server.panel.jobs.list().length,0);
});
