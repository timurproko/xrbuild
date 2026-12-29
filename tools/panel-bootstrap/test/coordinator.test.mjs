import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fixture,state,action,until} from './fixture.mjs';
import {requestOwner,main,waitForSetupPage} from '../bootstrap.mjs';
import {probePanel, selectedTarget} from '../runtime.mjs';
import {CURRENT_SUFFIX, defaultDevSnapshotRoot} from '../selection.mjs';

test('missing packages show a session before work; success verifies destination and replays without reinstall',async t=>{
  const f=fixture(t);let installs=0,starts=0,ready=false;
  const c=await f.coordinator({probe:async()=>({state:ready?'matching':'free'}),install:async()=>{installs++;f.install();},start:()=>{starts++;ready=true;return {};}});
  const m=await c.register(f.target);assert.equal(m.kind,'setup');assert.equal(installs,0);assert.equal((await state(m)).state,'waiting');
  assert.equal((await action(m)).status,202);const done=await until(()=>state(m),s=>s.state==='ready');
  assert.equal(done.url,`http://127.0.0.1:${f.target.port}/`);assert.equal(installs,1);assert.equal(starts,1);
  assert.equal((await action(m)).status,200);assert.equal(installs,1);assert.equal((await c.register(f.target)).kind,'panel');
});
test('ready core and responsive exact panel skip installer and unnecessary setup window',async t=>{
  const f=fixture(t);f.install();let calls=0,ready=false;
  const c=await f.coordinator({probe:async()=>({state:ready?'matching':'free'}),install:()=>{throw Error('unexpected install');},start:()=>{calls++;ready=true;return {};}});
  assert.equal((await c.register(f.target)).kind,'panel');assert.equal(calls,1);
  assert.equal((await c.register(f.target)).kind,'panel');assert.equal(calls,1);
});
test('repository shortcut observes first publication and reopens only its selected development child',async t=>{
  const f=fixture(t);f.install();
  const home=path.join(f.root,'dev-home');t.mock.method(os,'homedir',()=>home);
  const group=defaultDevSnapshotRoot(f.root), receipt=group+CURRENT_SUFFIX;
  const selected=group+'.g-00000000-0000-4000-8000-000000000001';
  const other=path.join(path.dirname(group),'other-00000000.g-00000000-0000-4000-8000-000000000002');
  let workspace, projects, starts=0, quits=0;
  const listener=http.createServer((req,res)=>res.end(JSON.stringify({app:'ds-control-panel',repo:f.root,workspace,projects})));
  await new Promise(r=>listener.listen(0,'127.0.0.1',r));
  f.cleanup(async()=>{listener.closeAllConnections();await new Promise(r=>listener.close(r));});
  const args=['--workspace=.xrbuild','--shortcut-launch=repository'];
  const target=selectedTarget(f.root,args,{XRB_DEV_SOURCE:path.join(f.root,'source'),XRB_PANEL_PORT:String(listener.address().port)});
  const probe=()=>probePanel(target,f.root,1500,async()=>holder);
  assert.equal(target.development,true);assert.equal(fs.existsSync(receipt),false);
  const c=await f.coordinator({
    probe:()=>workspace?probe():{state:'free'},
    quit:()=>{quits++;throw Error('must not quit a matching child');},
    start:()=>{
      starts++;assert.equal(fs.existsSync(receipt),false);
      workspace=projects=path.join(selected,'workspace');fs.mkdirSync(workspace,{recursive:true});
      fs.writeFileSync(receipt,JSON.stringify({version:1,current:path.basename(selected)}));return {};
    },
  });
  // The 500 ms fast path only picks whether an open shows the panel or the setup page first, and a loaded runner's
  // start can outlast it. Each open therefore waits for its own start and is judged by what that start observed.
  await c.register(target);
  const [session]=c.sessions.values();await session.promise;
  assert.equal(session.state,'ready');assert.equal(session.url,`http://127.0.0.1:${target.port}/`);assert.equal(starts,1);
  await requestOwner(c.pipe,target,f.root,async()=>true);await session.promise;
  assert.equal(session.state,'ready');assert.equal(starts,1);assert.equal(quits,0);
  workspace=projects=path.join(other,'workspace');fs.mkdirSync(workspace,{recursive:true});
  assert.equal((await probe()).state,'xrb-other','another group with the same core is not a match');
  workspace=projects=path.join(group,'workspace');fs.mkdirSync(workspace,{recursive:true});
  assert.equal((await probe()).state,'xrb-other','a previous plain snapshot is not the selected copy');
  fs.unlinkSync(receipt);
  assert.equal((await probe()).state,'matching','legacy layout remains reopenable without a receipt');
  fs.writeFileSync(receipt,JSON.stringify({version:1,current:path.basename(other)}));
  assert.equal((await probe()).state,'selection-unavailable');
  assert.equal(quits,0);
});
test('development shortcut matches Windows extended-length and ordinary path spellings',{skip:process.platform!=='win32'},async t=>{
  const f=fixture(t), home=path.join(f.root,'dev-home');
  const group=defaultDevSnapshotRoot(f.root,home);
  t.mock.method(os,'homedir',()=>path.toNamespacedPath(home));
  let workspace=path.join(group,'workspace');fs.mkdirSync(workspace,{recursive:true});
  const listener=http.createServer((req,res)=>res.end(JSON.stringify({app:'ds-control-panel',repo:f.root,workspace,projects:workspace})));
  await new Promise(r=>listener.listen(0,'127.0.0.1',r));
  f.cleanup(async()=>{listener.closeAllConnections();await new Promise(r=>listener.close(r));});
  const target=selectedTarget(f.root,['--workspace=.xrbuild','--shortcut-launch=repository'],{XRB_DEV_SOURCE:path.join(f.root,'source'),XRB_PANEL_PORT:String(listener.address().port)});
  assert.notEqual(target.workspace,workspace);
  const probe=()=>probePanel(target,f.root,1500,async()=>holder);
  assert.equal((await probe()).state,'matching');
  const generation=group+'.g-00000000-0000-4000-8000-000000000001';
  workspace=path.join(generation,'workspace');fs.mkdirSync(workspace,{recursive:true});
  fs.writeFileSync(group+CURRENT_SUFFIX,JSON.stringify({version:1,current:path.basename(generation)}));
  assert.equal((await probe()).state,'matching');
});
test('A to B to A revalidates ready sessions through IPC and still releases the idle coordinator',async t=>{
  const f=fixture(t);f.install();let occupant=null,starts=0,quits=0;
  const listener=http.createServer((req,res)=>res.end(JSON.stringify({app:'ds-control-panel',repo:f.root,workspace:occupant?.workspace,projects:occupant?.projects})));
  await new Promise(r=>listener.listen(0,'127.0.0.1',r));f.target.port=listener.address().port;
  f.cleanup(async()=>{listener.closeAllConnections();await new Promise(r=>listener.close(r));});
  const c=await f.coordinator({
    probe:async target=>occupant?probePanel(target,f.root,1500,async()=>holder):{state:'free'},
    quit:async()=>{quits++;occupant=null;return {needsConfirm:false};},
    start:(root,target)=>{starts++;occupant=target;return {};},
  },{releaseDelay:100});
  const targetB={...f.target,workspace:f.target.workspace+'-B',projects:f.target.projects+'-B'};
  for(const target of [f.target,targetB,f.target,f.target]) {
    const message=await requestOwner(c.pipe,target,f.root,async()=>true);
    assert.equal(message.kind,'panel');assert.equal(occupant.workspace,target.workspace);
  }
  assert.equal(starts,3);assert.equal(quits,2);
  await until(()=>new Promise(resolve=>{
    const socket=net.createConnection(c.pipe);socket.on('connect',()=>{socket.end();resolve(false);});socket.on('error',()=>resolve(true));
  }),closed=>closed,2000);
});
test('a cached ready session restarts after the panel leaves its port',async t=>{
  const f=fixture(t);f.install();let ready=false,starts=0;
  const c=await f.coordinator({probe:async()=>({state:ready?'matching':'free'}),start:()=>{starts++;ready=true;return {};}});
  assert.equal((await c.register(f.target)).kind,'panel');ready=false;
  assert.equal((await c.register(f.target)).kind,'panel');assert.equal(starts,2);
});
test('a truncated identity response reaches foreign confirmation instead of staying checking',async t=>{
  const f=fixture(t),listener=http.createServer((req,res)=>{
    res.writeHead(200,{'content-length':100});res.write('{');setTimeout(()=>res.destroy(),10);
  });
  await new Promise(r=>listener.listen(0,'127.0.0.1',r));f.target.port=listener.address().port;
  f.cleanup(async()=>{listener.closeAllConnections();await new Promise(r=>listener.close(r));});
  const c=await f.coordinator({probe:target=>probePanel(target,f.root,100,async()=>holder),start:()=>{throw Error('must wait for consent');}},{fastPathDelay:1});
  const message=await c.register(f.target);
  const asked=await until(()=>state(message),s=>s.state==='confirm',1000);
  assert.match(asked.message,/fixture.exe/);assert.equal((await action(message,'/api/keep')).status,200);
});
test('matching existing panel can open without missing-dependency repair underneath it',async t=>{
  const f=fixture(t);const c=await f.coordinator({probe:async()=>({state:'matching'}),snapshot:()=>{throw Error('must not inspect/install in-use deps');}});
  assert.equal((await c.register(f.target)).kind,'panel');
});
test('duplicate clicks coalesce one install; distinct modes retain own destinations',async t=>{
  const f=fixture(t);let installs=0,release;const barrier=new Promise(r=>release=r),ready=new Set();
  const c=await f.coordinator({probe:async target=>({state:ready.has(target.port)?'matching':'free'}),install:async()=>{installs++;f.install();await barrier;},start:(root,target)=>{ready.add(target.port);return {};}});
  const a=await c.register(f.target),a2=await c.register(f.target);assert.equal(a.url,a2.url);
  const b=await c.register({...f.target,mode:'user',explicit:false,workspace:path.join(f.root,'user'),projects:path.join(f.root,'user'),port:f.target.port+1});assert.notEqual(a.url,b.url);
  await Promise.all([action(a),action(a2),action(b)]);await until(async()=>installs,v=>v===1);
  const late=await c.register({...f.target,port:f.target.port+2});assert.equal(late.kind,'setup');assert.equal(ready.size,0);
  assert.equal((await state(a)).state,'installing');release();
  const [sa,sb]=await Promise.all([until(()=>state(a),s=>s.state==='ready'),until(()=>state(b),s=>s.state==='ready')]);
  assert.notEqual(sa.url,sb.url);assert.equal(installs,1);await until(async()=>ready.size,n=>n===3);
});
test('failure is persistent with explicit retry only; reconnect does not loop or cancel',async t=>{
  const f=fixture(t);let attempts=0,ready=false;
  const c=await f.coordinator({probe:async()=>({state:ready?'matching':'free'}),install:async()=>{if(++attempts===1)throw Error('network offline');f.install();},start:()=>{ready=true;return {};}});
  const m=await c.register(f.target);await action(m);assert.match((await until(()=>state(m),s=>s.state==='failed')).message,/offline/);
  assert.equal((await c.register(f.target)).url,m.url);assert.equal(attempts,1);await action(m);assert.equal(attempts,1);
  assert.equal((await action(m,'/api/retry')).status,202);await until(()=>state(m),s=>s.state==='ready');assert.equal(attempts,2);
});
test('running core and unsupported runtime remain explicit safe failures',async t=>{
  const f=fixture(t);let installs=0;
  for(const overrides of [{inUse:()=>true},{runtime:()=>{throw Error('unsupported Node');}}]){
    const c=await f.coordinator({probe:async()=>({state:'free'}),install:()=>installs++,...overrides});const m=await c.register(f.target);
    if((await state(m)).state==='waiting')await action(m);
    assert.equal((await until(()=>state(m),s=>s.state==='failed')).state,'failed');assert.equal(installs,0);await c.close();
  }
});
const holder={pid:4242,name:'fixture.exe',started:'2026-01-01T00:00:00.0000000Z'};
const otherPanel=f=>({state:'xrb-other',repo:path.join(f.root,'other-core'),workspace:f.target.workspace,projects:f.target.projects,holder});
test('idle other panel accepts clean quit, exposes closing progress and frees the port before launch',async t=>{
  const f=fixture(t);f.install();let found=otherPanel(f),quits=0,starts=0;
  const c=await f.coordinator({probe:async()=>found,quit:async(target,confirm)=>{quits++;assert.equal(confirm,false);return {needsConfirm:false};},stop:()=>{throw Error('must quit cleanly');},start:()=>{starts++;assert.equal(found.state,'free');found={state:'matching'};return {};}},{fastPathDelay:10});
  const m=await c.register(f.target),closing=await state(m);
  assert.equal(closing.state,'closing');assert.equal(closing.title,'Closing the other XR Build');assert.match(closing.message,/Waiting for port/);
  assert.equal((await action(m,'/api/close')).status,409);assert.equal(starts,0);found={state:'free'};
  await until(()=>state(m),s=>s.state==='ready');assert.equal(quits,1);assert.equal(starts,1);
});
test('busy panel explains the reason, shares confirmation and Keep it running ends startup untouched',async t=>{
  const f=fixture(t);let quits=0,starts=0,stops=0;
  const c=await f.coordinator({probe:async()=>otherPanel(f),quit:async()=>{quits++;return {needsConfirm:true,reason:'Demo is running; build is queued.'};},stop:()=>stops++,start:()=>starts++});
  const m=await c.register(f.target),asked=await state(m);
  assert.equal(asked.state,'confirm');assert.equal(asked.title,'The other XR Build is busy');assert.match(asked.message,/Demo is running/);
  assert.equal((await c.register(f.target)).url,m.url);assert.equal(quits,1);
  assert.equal((await action(m,'/api/keep')).status,200);assert.equal((await state(m)).state,'cancelled');
  assert.equal((await action(m,'/api/switch')).status,409);assert.equal(starts,0);assert.equal(stops,0);
});
test('Stop and switch repeats a busy panel quit with confirmation before starting',async t=>{
  const f=fixture(t);f.install();let found=otherPanel(f),flags=[],starts=0;
  const c=await f.coordinator({probe:async()=>found,quit:async(target,confirm)=>{flags.push(confirm);if(confirm)found={state:'free'};return {needsConfirm:!confirm,reason:'Demo is running'};},start:()=>{starts++;found={state:'matching'};return {};}});
  const m=await c.register(f.target);assert.equal((await action(m,'/api/switch')).status,202);
  await until(()=>state(m),s=>s.state==='ready');assert.deepEqual(flags,[false,true]);assert.equal(starts,1);
});
test('foreign program names its OS process and stops only after explicit confirmation',async t=>{
  for(const keep of [true,false]) {
    const f=fixture(t);f.install();let found={state:'foreign',holder},starts=0,stops=0;
    const c=await f.coordinator({probe:async()=>found,quit:()=>{throw Error('must not send quit to another program');},stop:async(port,expected)=>{assert.equal(port,f.target.port);assert.deepEqual(expected,holder);stops++;found={state:'free'};},start:()=>{starts++;found={state:'matching'};return {};}});
    const m=await c.register(f.target),s=await state(m);assert.equal(s.state,'confirm');assert.match(s.message,/fixture.exe \(process 4242\)/);assert.equal(stops,0);assert.equal(starts,0);
    const u=new URL(m.url);
    assert.equal((await action(m,'/api/switch',{headers:{origin:u.origin}})).status,403);
    assert.equal((await action(m,'/api/switch',{headers:{origin:'https://foreign.invalid',authorization:'Bearer '+u.hash.slice(1)}})).status,403);
    assert.equal((await action(m,'/api/switch',{body:'4242'})).status,400);assert.equal(stops,0);
    await action(m,keep?'/api/keep':'/api/switch');await until(()=>state(m),s=>s.state===(keep?'cancelled':'ready'));
    assert.equal(stops,keep?0:1);assert.equal(starts,keep?0:1);
  }
});
test('a changed listener cannot inherit consent to stop a foreign program or busy panel',async t=>{
  for(const panel of [false,true]) {
    const f=fixture(t);let found=panel?otherPanel(f):{state:'foreign',holder},stops=0,quits=0,starts=0;
    const c=await f.coordinator({probe:async()=>found,quit:async()=>{quits++;return {needsConfirm:true,reason:'busy'};},stop:()=>stops++,start:()=>starts++});
    const m=await c.register(f.target);found={...found,holder:{...holder,started:'2026-02-01T00:00:00Z'}};
    await action(m,'/api/switch');assert.match((await until(()=>state(m),s=>s.state==='failed')).message,/holder changed/);
    assert.equal(stops,0);assert.equal(starts,0);assert.equal(quits,panel?1:0);
  }
});
test('accepted panel quit gets a grace period before verified forced stop and startup',async t=>{
  const f=fixture(t);f.install();let found=otherPanel(f),accepted=0,stops=0;
  const c=await f.coordinator({probe:async()=>found,quit:async()=>{accepted=Date.now();return {needsConfirm:false};},stop:async(port,expected)=>{assert.ok(Date.now()-accepted>=30);assert.deepEqual(expected,holder);stops++;found={state:'free'};},start:()=>{found={state:'matching'};return {};}},{quitTimeout:30,fastPathDelay:1});
  const m=await c.register(f.target);assert.equal(stops,0);await until(()=>state(m),s=>s.state==='ready');assert.equal(stops,1);
});
test('rejected quit and replacement listener during grace period never trigger forced stop',async t=>{
  for(const replace of [false,true]) {
    const f=fixture(t);f.install();let found=otherPanel(f),stops=0,starts=0;
    const c=await f.coordinator({probe:async()=>found,quit:async()=>{if(!replace)throw Error('Wait for desktop setup to finish');found={state:'foreign',holder:{...holder,pid:5252}};return {needsConfirm:false};},stop:()=>stops++,start:()=>starts++},{quitTimeout:10});
    const m=await c.register(f.target);assert.equal((await until(()=>state(m),s=>s.state==='failed')).state,'failed');assert.equal(stops,0);assert.equal(starts,0);
  }
});
test('active close cannot orphan setup, and a failed-live server retry never duplicates it',async t=>{
  const f=fixture(t);f.install();let starts=0;const c=await f.coordinator({probe:async()=>({state:'free'}),start:()=>{starts++;return {};}});
  const m=await c.register(f.target);await until(()=>state(m),s=>s.state==='failed');assert.equal(starts,1);
  await action(m,'/api/retry');assert.equal((await action(m,'/api/close')).status,409);
  await until(()=>state(m),s=>s.state==='failed');assert.equal(starts,1);
});
test('early child exit cannot look successful merely because spawning succeeded',async t=>{
  const f=fixture(t);f.install();const c=await f.coordinator({probe:async()=>({state:'free'}),start:()=>({exitCode:1})});const m=await c.register(f.target);
  const s=await state(m);assert.equal(s.state,'failed');assert.match(s.message,/exited before/);assert.equal(s.url,null);
});
test('session HTTP requires exact Host/Origin/capability and allowlisted actions/assets',async t=>{
  const f=fixture(t);let calls=0;const c=await f.coordinator({probe:async()=>({state:'free'}),install:()=>calls++}),m=await c.register(f.target),url=new URL(m.url),auth={authorization:'Bearer '+url.hash.slice(1)};
  assert.equal((await fetch(url.origin+'/api/state')).status,403);
  const forgedHost=await new Promise((resolve,reject)=>{const request=http.get({host:'127.0.0.1',port:url.port,path:'/api/state',headers:{...auth,host:'foreign.invalid'}},response=>{response.resume();resolve(response.statusCode);});request.on('error',reject);});
  assert.equal(forgedHost,403);
  assert.equal((await fetch(url.origin+'/api/state',{headers:{...auth,origin:'https://foreign.invalid'}})).status,403);
  assert.equal((await action(m,'/api/start',{headers:auth})).status,403);
  assert.equal((await action(m,'/api/start',{headers:{...auth,origin:'https://foreign.invalid'}})).status,403);
  assert.equal((await action(m,'/api/start',{body:'arbitrary command'})).status,400);
  assert.equal((await fetch(url.origin+'/package.json',{headers:auth})).status,403);
  assert.equal((await fetch(url.origin+'/api/state?token=secret',{headers:auth})).status,400);
  assert.equal((await fetch(url.origin+'/startup.js')).status,200);
  const scrollbars=await fetch(url.origin+'/design-system/enhancers/scrollbars.js');assert.equal(scrollbars.status,200);assert.match(scrollbars.headers.get('content-type'),/javascript/);assert.match(await scrollbars.text(),/installOverlayScrollbars/);assert.equal(calls,0);
  // Every script the page loads, and every module they import, must be served, or the modal never opens.
  const page=await (await fetch(url.origin+'/')).text(),pending=[...page.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m=>new URL(m[1],url.origin).href),loaded=new Set();
  while(pending.length){const href=pending.pop();if(loaded.has(href))continue;loaded.add(href);
    const r=await fetch(href);assert.equal(r.status,200,href);assert.match(r.headers.get('content-type'),/javascript/,href);
    for(const m of (await r.text()).matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/g))pending.push(new URL(m[1],href).href);}
  for(const asset of ['design-system/enhancers/workspace-layout.js','design-system/enhancers/range-control.js','design-system/enhancers/dom-controls.js','shared/react-root.js'])assert.ok(loaded.has(url.origin+'/'+asset),asset);
  for(const asset of ['app.js','preset-menu.js','page-loading.js','../package.json'])assert.equal((await fetch(url.origin+'/'+asset,{headers:auth})).status,403,asset);
  const response=await fetch(url.origin+'/');assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(response.headers.get('access-control-allow-origin'),null);
});
test('unknown/malformed IPC owners are not trusted and no lock/process cleanup happens',async t=>{
  const f=fixture(t),c=await f.coordinator({probe:async()=>({state:'free'})});
  await assert.rejects(requestOwner(c.pipe,f.target,f.root,async()=>false),/Unverified/);
  await new Promise((resolve,reject)=>{const s=net.createConnection(c.pipe,()=>s.write('not json\n'));s.on('data',()=>s.end());s.on('end',resolve);s.on('error',reject);});
  assert.equal((await c.register(f.target)).kind,'setup');
});
test('browser acknowledgement is required; unavailable UI does not install invisibly',async t=>{
  const f=fixture(t);let calls=0;const c=await f.coordinator({probe:async()=>({state:'free'}),install:()=>calls++});const m=await c.register(f.target);
  await assert.rejects(waitForSetupPage(m.url,30),/setup page did not open/);assert.equal(calls,0);
  await state(m);await waitForSetupPage(m.url,100);assert.equal(calls,0);
});
test('browser launch failure does not start hidden dependency installation',async t=>{
  const f=fixture(t);let installs=0,fallback='',oldCode=process.exitCode;
  try{await main(['--shortcut-launch=user'],{root:f.root,directory:path.join(f.root,'main-runtime'),create:opts=>f.coordinator({probe:async()=>({state:'free'}),install:()=>installs++},{...opts,pipe:process.platform==='win32'?opts.pipe:'\0xr-main-'+path.basename(f.root)}),browser:async()=>{throw Error('no browser');},fallback:async text=>fallback=text});}
  finally{process.exitCode=oldCode;}
  assert.match(fallback,/no browser/);assert.equal(installs,0);
});
