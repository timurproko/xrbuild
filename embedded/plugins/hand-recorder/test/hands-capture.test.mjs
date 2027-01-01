import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createHandsCapture } from '../hands-capture.mjs';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
import { RecordingLibrary } from '../library.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory, onTeardown } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

async function fixture(t,options={}){
  const home=await temporaryDirectory(t,{prefix:'hands-capture'});
  let now=1000,held=false,reservations=0,releases=0,finishes=0,max=5,nextTimer=0;
  const timers=new Map(),intervals=new Set(),listeners=new Set(),handles=new Set(),abort=new AbortController();
  const source={version:1,sourceId:'source',sourceEpoch:'source-epoch',observationEpoch:'observation-epoch',targetId:'app',sessionId:'session',owner:'workspace:example',provider:'native',providerVersion:'1.2.3',kind:'app',eligible:true,reason:'',lastSequence:1,clockMapping:{offsetMs:900,uncertaintyMs:0}};
  let target={targetId:'app',targetEpoch:'run',sessionId:'session',headerId:'header',kind:'app',running:true,paused:false,changedAtMs:1000,enabledKinds:['hands'],sources:[source]};
  const snapshot=()=>structuredClone({version:1,nowMs:now,targets:[target]});
  const capability={version:1,snapshot,subscribe(fn){listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);}};
  const activity={version:1,available:()=>!held,reserveCapture(){if(held)throw new Error('activity-busy');held=true;reservations++;let released=false;return{release(){if(!released){held=false;releases++;released=true;}}};}};
  const raw={version:1,limits:{handles:8},observe(s){
    const queue=[];let waiting=null,closed=false;
    const h={source:s.sourceEpoch,startAfterSequence:s.lastSequence,read(){if(queue.length)return Promise.resolve(queue.shift());if(closed)return Promise.resolve(null);return new Promise(resolve=>waiting=resolve);},close(){closed=true;handles.delete(h);waiting?.(null);waiting=null;},deliver(e){if(closed)return;if(waiting){const resolve=waiting;waiting=null;resolve(e);}else queue.push(e);}};
    if(options.frontier)h.frontier=options.frontier;
    handles.add(h);return h;
  }};
  const writer=options.createWriter??(async(...args)=>{const w=await createCaptureWriter(...args),finish=w.finish;w.finish=(...args)=>{finishes++;return finish(...args);};return w;});
  const capture=createHandsCapture({workspace:home,capabilities:{inputCaptureTargetsV1:capability,rawHandPublicationsV1:raw,inputActivityV1:activity},settings:()=>({maxDurationSeconds:max}),signal:abort.signal},{now:()=>now,createWriter:writer,setInterval:fn=>{intervals.add(fn);return fn;},clearInterval:fn=>intervals.delete(fn),setTimeout:(fn,delay)=>{const id=++nextTimer;timers.set(id,{fn,at:now+delay});return id;},clearTimeout:id=>timers.delete(id)});
  onTeardown(t,()=>capture.close());
  const broadcast=()=>{for(const fn of listeners)fn(snapshot());};
  const advance=ms=>{now+=ms;for(const fn of intervals)fn();for(const [id,timer]of [...timers])if(timer.at<=now){timers.delete(id);timer.fn();}};
  const emit=(sequence,captureTimeMs,frame={})=>{
    source.lastSequence=sequence;
    const e={version:1,kind:'publication',...source,sequence,captureTimeMs,publishTimeMs:captureTimeMs+1,frame:{type:2,version:2,seq:sequence,hostTimeMs:captureTimeMs+1,captureTimeMs,trackingHz:60,capabilities:{pinch:true,grab:true,palm:true},hands:[],...frame}};e.kind='publication';
    for(const h of handles)if(h.source===source.sourceEpoch)h.deliver(structuredClone(e));
  };
  const start=(commandId='start')=>capture.start({commandId,headerId:'header',targetEpoch:target.targetEpoch});
  const read=async()=>{const r=await openRecording(path.join(home,'recordings',capture.status().latestSavedId+'.xrtake'));const events=[];for await(const e of r.events())events.push(e);const header=r.header,tracks=r.tracks;await r.close();return{header,tracks,events};};
  return {home,capture,abort,source,start,read,emit,advance,broadcast,get wall(){return now;},gap(sequence,captureTimeMs){source.lastSequence=sequence;for(const h of handles)h.deliver({kind:'gap',sequence,throughSequence:sequence,captureTimeMs,publishTimeMs:null,reason:'invalid-joint'});},get target(){return target;},set target(v){target=v;broadcast();},set max(v){max=v;},get held(){return held;},get reservations(){return reservations;},get releases(){return releases;},get finishes(){return finishes;},set externalBusy(v){held=v;},get handleCount(){return handles.size;}};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// XR2-207: Finish must drain a delayed raw publication without extending the pinned interval.
for(const stop of ['user','maximum','loss','timeout','unsupported'])test(`standalone Hands stop boundary: ${stop}`,async t=>{
  const frontier=Promise.withResolvers();
  const f=await fixture(t,{frontier:stop==='unsupported'?undefined:()=>frontier.promise});
  f.target={...f.target,kind:'hands'}; await f.start();
  f.advance(100);f.emit(2,180);await flush();
  const isMax=stop==='maximum';f.advance(isMax?4900:100);
  const save=f.capture.finish();assert.equal(f.capture.status().phase,'saving');
  if(stop==='loss'){f.gap(3,250);frontier.resolve(3);}
  else if(stop==='timeout')f.advance(1000);
  else if(stop!=='unsupported'){f.emit(3,isMax?5090:290);f.emit(4,isMax?5100:300);frontier.resolve(4);}
  await save;frontier.resolve(null);
  const {header,events}=await f.read();
  const reason={loss:'input-gap',timeout:'drain-incomplete',unsupported:'user-prefix'}[stop]??null;
  const durationMs=isMax?5000:stop==='loss'?150:200;
  assert.deepEqual(header.integrity,{endMs:durationMs,reason});
  assert.equal(header.complete,reason===null);assert.equal(f.finishes,1);
  assert.deepEqual(events.filter(e=>e.data.type==='publication').map(e=>[e.sourceSequence,e.offsetMs]),reason?[[2,80]]:[[2,80],[3,isMax?4990:190]]);
});

// Literal baselines intentionally precede the extraction. Expected bytes/fields must not
// be derived from the adapter, descriptor builder or coordinator under test.
test('literal baseline: hand track and ordered records across an applied Pause retain their exact shape',async t=>{
  const f=await fixture(t);await f.start();f.advance(10);f.emit(2,110);await flush();
  f.advance(10);f.target={...f.target,paused:true,changedAtMs:1020};
  f.advance(60000);f.emit(3,60120);await flush();
  f.target={...f.target,paused:false,changedAtMs:61020};
  f.advance(10);f.emit(4,60130);await flush();f.advance(10);await f.capture.finish();
  const saved=await f.read();
  assert.deepEqual(saved.tracks,[{
    trackId:'hands-0',kind:'hands',schema:{id:'provider-hands-v1',version:1},
    source:{owner:'workspace:example',id:'native',sourceEpoch:'source-epoch',trackEpoch:'observation-epoch',sessionId:'session',providerVersion:'1.2.3'},
    capture:{stage:'provider-publication',fidelity:'original-provider-published'},units:'panel-metres:x-right,y-up,z-viewer',
    clock:{domain:'windows-qpc-ms',mappings:[{segment:0,sourceOriginMs:0,offsetOriginMs:0,scale:1,uncertaintyMs:null}]},
    initialState:{known:false},bounds:{eventBytes:2097152,stateItems:255,textBytes:0},
  }]);
  assert.deepEqual(saved.events,[
    {trackId:'hands-0',trackSequence:1,clipSequence:1,offsetMs:10,sourceSequence:null,clocks:{captureMs:null,publishMs:null,arrivalMs:null},uncertaintyMs:null,origin:'boundary',data:{type:'clock-segment',mapping:{segment:1,sourceOriginMs:110,offsetOriginMs:10,scale:1,uncertaintyMs:0}}},
    {trackId:'hands-0',trackSequence:2,clipSequence:2,offsetMs:10,sourceSequence:2,clocks:{captureMs:110,publishMs:111,arrivalMs:null},uncertaintyMs:0,origin:'physical',data:{type:'publication',sample:{sequence:2,captureTimeMs:110,publishTimeMs:111,frame:{type:2,version:2,seq:2,hostTimeMs:111,captureTimeMs:110,trackingHz:60,capabilities:{pinch:true,grab:true,palm:true},hands:[]}}}},
    {trackId:'hands-0',trackSequence:3,clipSequence:3,offsetMs:30,sourceSequence:null,clocks:{captureMs:null,publishMs:null,arrivalMs:null},uncertaintyMs:null,origin:'boundary',data:{type:'clock-segment',mapping:{segment:2,sourceOriginMs:60130,offsetOriginMs:30,scale:1,uncertaintyMs:0}}},
    {trackId:'hands-0',trackSequence:4,clipSequence:4,offsetMs:30,sourceSequence:4,clocks:{captureMs:60130,publishMs:60131,arrivalMs:null},uncertaintyMs:0,origin:'physical',data:{type:'publication',sample:{sequence:4,captureTimeMs:60130,publishTimeMs:60131,frame:{type:2,version:2,seq:4,hostTimeMs:60131,captureTimeMs:60130,trackingHz:60,capabilities:{pinch:true,grab:true,palm:true},hands:[]}}}},
  ]);
  assert.deepEqual({durationMs:saved.header.durationMs,complete:saved.header.complete,stopReason:saved.header.stopReason,integrity:saved.header.integrity,timeline:saved.header.timeline},
    {durationMs:40,complete:false,stopReason:'user-prefix',integrity:{endMs:40,reason:'user-prefix'},timeline:{clock:'active-monotonic',pausedTime:'excluded',latenessMs:500}});
  const s=f.capture.status();assert.deepEqual({phase:s.phase,error:s.error,reason:s.latestSavedPartialReason,saveSerial:s.saveSerial,reservations:f.reservations,releases:f.releases,finishes:f.finishes,handles:f.handleCount},
    {phase:'saved',error:'',reason:'user-prefix',saveSerial:1,reservations:1,releases:1,finishes:1,handles:0});
});
test('literal baseline: eligibility guidance and no-raw capability behavior remain stable',async t=>{
  const f=await fixture(t);
  assert.deepEqual(f.capture.status().targets,[{targetId:'app',targetEpoch:'run',headerId:'header',eligible:true,reason:'',groups:{hands:''}}]);
  f.target={...f.target,enabledKinds:['hands','mouse']};
  assert.equal(f.capture.status().targets[0].reason,'Digital clip integration unavailable: this app enables mouse or keyboard input, which recordings cannot hold yet.');
  f.target={...f.target,enabledKinds:['hands'],pauseKnown:false};
  assert.equal(f.capture.status().targets[0].reason,'The target Pause application is unverified.');
  const missing=createHandsCapture({workspace:f.home,capabilities:{}},{setInterval:()=>null,clearInterval:()=>{}});
  t.after(()=>missing.close());assert.deepEqual(missing.status().targets,[]);
  await assert.rejects(missing.start({commandId:'missing',headerId:'header',targetEpoch:'run'}),{message:'Capture requires compatible target, raw-hand and activity capabilities.'});
  assert.equal(f.reservations,0);
});

test('discovery is inert; stale, unsupported and shared-busy targets cannot reserve or create files',async t=>{
  const f=await fixture(t);assert.equal(f.capture.status().targets[0].eligible,true);await assert.rejects(fs.stat(path.join(f.home,'recordings')),{code:'ENOENT'});
  f.source.eligible=false;await assert.rejects(f.start(),/fresh/);f.source.eligible=true;
  f.target={...f.target,enabledKinds:['hands','keyboard']};await assert.rejects(f.start(),/Digital clip integration unavailable/);
  f.target={...f.target,enabledKinds:['hands']};f.externalBusy=true;await assert.rejects(f.start(),/playback/);f.externalBusy=false;
  assert.equal(f.reservations,0);await assert.rejects(fs.stat(path.join(f.home,'recordings')),{code:'ENOENT'});
});
test('raw hands preserve provenance and original clocks; Pause excludes time and data with a new resume mapping',async t=>{
  const f=await fixture(t);const first=f.start(),duplicate=f.start();await Promise.all([first,duplicate]);assert.equal(f.reservations,1);
  f.advance(10);f.emit(2,110);await flush();
  f.advance(10);f.target={...f.target,paused:true,changedAtMs:1020};f.emit(3,130);await flush();
  f.advance(60000);assert.equal(f.capture.status().phase,'recording');assert.equal(f.capture.status().take.elapsedMs,20);
  f.target={...f.target,paused:false,changedAtMs:61020};f.emit(4,60120);await flush();
  f.advance(10);f.emit(5,60130);await flush();f.advance(10);
  await f.capture.finish();assert.equal(f.releases,1);assert.equal(f.finishes,1);assert.equal(f.handleCount,0);
  const r=await f.read(),pubs=r.events.filter(e=>e.data.type==='publication');assert.deepEqual(pubs.map(e=>e.sourceSequence),[2,4,5]);assert.deepEqual(pubs.map(e=>e.offsetMs),[10,20,30]);assert.deepEqual(pubs.map(e=>e.clocks.captureMs),[110,60120,60130]);
  assert.equal(r.tracks[0].source.providerVersion,'1.2.3');assert.equal(r.tracks[0].source.id,'native');assert.equal(r.header.durationMs,40);assert.equal(r.header.complete,false,'no native stop watermark: explicitly finalized known prefix');assert.equal(r.header.stopReason,'user-prefix');assert.equal(r.events.filter(e=>e.data.type==='clock-segment').length,2);
});
test('Pause interval history has an explicit finite bound without a wall-duration cap',async t=>{
  const f=await fixture(t);await f.start();for(let i=0;i<128;i++){f.advance(1);f.target={...f.target,paused:true,changedAtMs:1001+i};f.target={...f.target,paused:false,changedAtMs:1001+i};}
  await f.capture.finish();assert.equal((await f.read()).header.integrity.reason,'pause-boundary-limit');assert.equal(f.releases,1);
});
test('complete published hand evidence and mixed-channel wire sequence survive owned recording',async t=>{
  const f=await fixture(t);await f.start();f.advance(10);
  const vector=[-0,.125,-.25],hand={id:-7,handedness:-1,grabbing:true,pinch:[true,false,true,false],keypoints:Array.from({length:21},()=>vector),scores:Array(21).fill(.5),pinchPositions:Array.from({length:4},()=>vector),grabPosition:vector,palm:Array.from({length:4},()=>vector)};
  f.emit(2,110,{seq:101,hands:[hand]});vector[1]=999;await flush();f.advance(10);await f.capture.finish();
  const e=(await f.read()).events.find(e=>e.data.type==='publication');assert.equal(e.sourceSequence,2);assert.equal(e.data.sample.frame.seq,101);assert.equal(e.data.sample.frame.hands[0].keypoints[20][1],.125);assert.equal(Object.is(e.data.sample.frame.hands[0].palm[0][0],-0),true);assert.equal(e.clocks.arrivalMs,null,'unknown arrival is not inferred');
  assert.equal(JSON.stringify(f.capture.status()).includes('keypoints'),false,'status contains no pose payload');
});
test('a source gap seals before its mapped first loss, not at later receipt time',async t=>{
  const f=await fixture(t);await f.start();f.advance(10);f.emit(2,110);await flush();f.advance(100);f.gap(3,150);await flush();await f.capture.finish();
  const r=await f.read();assert.equal(r.header.durationMs,50);assert.equal(r.header.integrity.reason,'input-gap');assert.equal(r.events.filter(e=>e.data.type==='publication').length,1);
});
test('unknown first loss without a checkpoint cannot invent a usable prefix',async t=>{
  const f=await fixture(t);await f.start();f.advance(100);f.gap(2,null);await flush();await f.capture.finish();assert.equal(f.capture.status().phase,'error');assert.equal(f.releases,1);assert.deepEqual(await new RecordingLibrary(f.home).list(),[]);
});
test('backend Max pins the start setting and saves once without frames or a visible browser',async t=>{
  const f=await fixture(t);await f.start();f.max=600;f.source.eligible=false;
  f.advance(4999);assert.equal(f.capture.status().phase,'recording');assert.equal(f.capture.status().take.maxMs,5000);
  f.advance(1);const a=f.capture.finish(),b=f.capture.finish();assert.equal(a,b);assert.equal(f.held,true,'Saving retains activity ownership');await a;
  const r=await f.read();assert.equal(r.header.durationMs,5000);assert.equal(r.header.stopReason,'maximum-prefix');assert.deepEqual(r.events,[],'quiet is not fabricated empty input');assert.equal(f.finishes,1);assert.equal(f.releases,1);
});
test('an uncertain target Pause trims to its command frontier instead of claiming active time afterwards',async t=>{
  const f=await fixture(t);await f.start();f.advance(5);f.emit(2,105);await flush();f.advance(995);f.target={...f.target,pauseKnown:false,changedAtMs:1010};await f.capture.finish();const r=await f.read();assert.equal(r.header.durationMs,10);assert.equal(r.header.integrity.reason,'pause-unverified');assert.equal(r.events.filter(e=>e.data.type==='publication').length,1);
});
for(const paused of [true,false])test(`unverified ${paused?'Pause':'Resume'} holds Max and excludes publications until consumer confirmation`,async t=>{
  const f=await fixture(t);await f.start();f.advance(10);f.emit(2,110);await flush();f.advance(10);
  if(!paused)f.target={...f.target,paused:true,changedAtMs:f.wall};
  f.target={...f.target,paused,pauseKnown:false,changedAtMs:f.wall};const before=f.capture.status().take.elapsedMs;
  f.advance(1000);f.emit(3,f.wall-900);await flush();
  assert.equal(f.capture.status().phase,'recording');assert.equal(f.capture.status().take.pauseKnown,false);assert.equal(f.capture.status().take.elapsedMs,before,'unverified control cannot consume Max');
  f.target={...f.target,paused,pauseKnown:true,changedAtMs:f.wall};assert.equal(f.capture.status().take.elapsedMs,before,'confirmation cannot backfill uncertain time');
  f.target={...f.target,paused:false,pauseKnown:true,changedAtMs:f.wall};f.advance(10);f.emit(4,f.wall-900);await flush();f.advance(10);await f.capture.finish();
  const r=await f.read();assert.equal(r.header.durationMs,40);assert.deepEqual(r.events.filter(e=>e.data.type==='publication').map(e=>e.sourceSequence),[2,4],'uncertain input never becomes valid active-time data');
});
test('an unconfirmed control has a wall deadline and saves only its verified prefix',async t=>{
  const f=await fixture(t);await f.start();f.advance(20);f.target={...f.target,paused:false,pauseKnown:false,changedAtMs:f.wall};f.advance(5000);await f.capture.finish();
  const r=await f.read();assert.equal(r.header.durationMs,20);assert.equal(r.header.integrity.reason,'pause-unverified');assert.equal(f.releases,1);
});
test('unverified control at the arm frontier cannot invent a positive usable prefix',async t=>{
  const f=await fixture(t);await f.start();f.target={...f.target,pauseKnown:false,changedAtMs:f.wall};f.advance(5000);await f.capture.finish();assert.equal(f.capture.status().take.elapsedMs,0);assert.equal(f.capture.status().phase,'error');assert.equal(f.releases,1);assert.deepEqual(await new RecordingLibrary(f.home).list(),[]);
});
for(const admittedOffset of [4,5,6])test(`already-admitted offset ${admittedOffset} respects the exclusive pause frontier at 5`,async t=>{
  const f=await fixture(t);await f.start();f.emit(2,100+admittedOffset);await flush();f.advance(5);
  f.target={...f.target,paused:true,pauseKnown:false,changedAtMs:f.wall};
  if(admittedOffset>=5){assert.ok(['saving','saved'].includes(f.capture.status().phase),'frontier input must automatically seal the verified prefix');await f.capture.finish();}else assert.equal(f.capture.status().phase,'recording');
  f.advance(1500);f.target={...f.target,pauseKnown:true,changedAtMs:f.wall};f.target={...f.target,paused:false,changedAtMs:f.wall};
  f.advance(10);f.emit(3,f.wall-900);await flush();f.advance(10);await f.capture.finish();const r=await f.read();
  if(admittedOffset<5){assert.equal(r.header.durationMs,25);assert.deepEqual(r.events.filter(e=>e.data.type==='publication').map(e=>[e.sourceSequence,e.offsetMs]),[[2,4],[3,15]]);}
  else{assert.equal(r.header.durationMs,5);assert.equal(r.header.integrity.reason,'pause-unverified');assert.deepEqual(r.events,[],'the frontier and later observations are excluded, even after confirmation');}
  assert.equal(f.finishes,1);assert.equal(f.releases,1);
});
test('already-admitted future input is excluded by a verified uncertain-frontier prefix',async t=>{
  const f=await fixture(t);await f.start();f.emit(2,110);await flush();f.advance(5);f.target={...f.target,pauseKnown:false,changedAtMs:f.wall};await f.capture.finish();const r=await f.read();assert.equal(r.header.durationMs,5);assert.equal(r.header.integrity.reason,'pause-unverified');assert.deepEqual(r.events,[]);
});
test('simultaneous target Stop/manual Save is exactly once and stale target epochs cannot start',async t=>{
  const f=await fixture(t);await f.start();f.advance(100);f.target={...f.target,running:false,changedAtMs:1100};await Promise.all([f.capture.finish(),f.capture.finish()]);assert.equal(f.finishes,1);assert.equal(f.releases,1);
  f.target={...f.target,running:true,targetEpoch:'new-run'};await assert.rejects(f.capture.start({commandId:'old',headerId:'header',targetEpoch:'run'}),/Start this target/);await f.start('new');f.advance(100);await f.capture.finish();assert.equal(f.reservations,2);assert.equal(f.finishes,2);
});
test('source replacement and clock discontinuity finalize explicit prefixes without acquiring replacements',async t=>{
  for(const kind of ['epoch','clock'])await t.test(kind,async t=>{
    const f=await fixture(t);await f.start();f.advance(100);
    if(kind==='epoch')f.source.sourceEpoch='replacement';else f.source.clockMapping.offsetMs=950;
    f.broadcast();await f.capture.finish();assert.equal(f.finishes,1);assert.equal(f.reservations,1);assert.equal((await f.read()).header.complete,false);
  });
});
test('owner abort during arming cannot publish or release before writer cleanup completes',async t=>{
  let resolve;const f=await fixture(t,{createWriter:(...args)=>new Promise(r=>{resolve=async()=>r(await createCaptureWriter(...args));})});
  const start=f.start();const rejected=assert.rejects(start,/changed while arming/);f.abort.abort();assert.equal(f.held,true);await resolve();await rejected;await f.capture.close();assert.equal(f.releases,1);assert.deepEqual(await new RecordingLibrary(f.home).list(),[]);
});
test('unverified writer construction failure retains shared activity',async t=>{
  const f=await fixture(t,{createWriter:async()=>{throw new Error('writer setup failed');}});await assert.rejects(f.start(),/setup failed/);assert.equal(f.capture.status().busy,true);assert.equal(f.releases,0);
});
test('unverified writer close retains shared activity and refuses another Record',async t=>{
  const f=await fixture(t,{createWriter:async()=>({status:{cleanupVerified:false},checkpoint:async()=>{},finish:async()=>{throw new Error('close failed');},sealPartial(){},enqueue(){return true;},abandon:async()=>{}})});
  await f.start();f.advance(100);await f.capture.finish();assert.equal(f.capture.status().busy,true);assert.equal(f.held,true);assert.equal(f.releases,0);await assert.rejects(f.start('again'),/already recording or saving/);
});
