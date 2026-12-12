// Coordinator contract only: synthetic kinds and a bounded fake writer, not new production codecs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputCapture } from '../input-capture.mjs';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('registered adapters own discovery and payloads while one coordinator owns the take',async t=>{
  let now=1000,reservations=0,releases=0,finishes=0,cleanupVerified=false;
  const listeners=new Set(),handles=new Map(),records=[],declarations=[];
  const target={targetId:'app',targetEpoch:'run',sessionId:'session',headerId:'header',kind:'app',running:true,paused:false,changedAtMs:1000,enabledKinds:['alpha','beta'],
    streams:[{kind:'alpha',id:'a',epoch:'one',lastSequence:1,clockMapping:{offsetMs:900,uncertaintyMs:0}},{kind:'beta',id:'b',epoch:'two',lastSequence:1,clockMapping:{offsetMs:900,uncertaintyMs:0}}]};
  const snapshot=()=>structuredClone({targets:[target]});
  const adapter=kind=>({
    kind,supported:true,sources:t=>t.streams.filter(s=>s.kind===kind),sourceKey:s=>s.id+':'+s.epoch,
    unavailable:()=>'',eligible:()=>true,descriptor:(s,i)=>({trackId:kind+'-'+i,kind,source:s.id}),
    observe(source){
      let pending,closed=false;
      const handle={startAfterSequence:source.lastSequence,read:()=>closed?Promise.resolve(null):new Promise(resolve=>{pending=resolve;}),
        close(){closed=true;pending?.(null);pending=null;},deliver(value){const resolve=pending;pending=null;resolve(value);}};
      handles.set(kind,handle);return handle;
    },
    record:wire=>wire===null?null:({kind:'publication',sequence:wire.serial,sourceSequence:wire.original,sourceTimeMs:wire.time,
      data:{type:kind,value:wire.value},clocks:{captureMs:null,publishMs:wire.time,arrivalMs:null},origin:'physical'}),
  });
  let sealed;
  const capture=createInputCapture({workspace:'unused-synthetic-home',capabilities:{
    get rawHandPublicationsV1(){throw new Error('Coordinator must not read a kind-specific capability');},
    inputCaptureTargetsV1:{version:1,snapshot,subscribe(fn){listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);}},
    inputActivityV1:{version:1,available:()=>true,reserveCapture(){reservations++;return{release(){releases++;}};}},
  }},{adapters:[adapter('alpha'),adapter('beta')],capabilityReason:'missing',unsupportedReason:'unsupported'},{
    now:()=>now,setInterval:()=>null,clearInterval(){},setTimeout:()=>null,clearTimeout(){},
    async createWriter(home,options){
      declarations.push(...options.tracks);
      return {get status(){return{cleanupVerified};},enqueue(event,ordinal){records.push({event,ordinal});return true;},
        sealPartial(reason,offset){sealed={reason,offset};},async finish(duration,reason){finishes++;assert.equal(releases,0);assert.equal(duration,20);assert.equal(reason,'user');cleanupVerified=true;return{id:options.id};}};
    },
  });
  t.after(()=>capture.close());
  assert.equal(handles.size,0,'discovery is passive');assert.equal(capture.status().targets[0].eligible,true);
  await capture.start({commandId:'start',headerId:'header',targetEpoch:'run'});
  now=1010;
  handles.get('beta').deliver({serial:2,original:72,time:110,value:'second-kind-first'});target.streams[1].lastSequence=2;await flush();
  handles.get('alpha').deliver({serial:2,original:42,time:110,value:'first-kind-second'});target.streams[0].lastSequence=2;await flush();
  now=1020;await capture.finish();
  assert.deepEqual(declarations,[{trackId:'alpha-0',kind:'alpha',source:'a'},{trackId:'beta-1',kind:'beta',source:'b'}]);
  assert.deepEqual(records.map(({event,ordinal})=>({track:event.trackId,sequence:event.trackSequence,source:event.sourceSequence,offset:event.offsetMs,type:event.data.type,ordinal})),[
    {track:'beta-1',sequence:1,source:null,offset:10,type:'clock-segment',ordinal:1},
    {track:'beta-1',sequence:2,source:72,offset:10,type:'beta',ordinal:2},
    {track:'alpha-0',sequence:1,source:null,offset:10,type:'clock-segment',ordinal:3},
    {track:'alpha-0',sequence:2,source:42,offset:10,type:'alpha',ordinal:4},
  ]);
  assert.deepEqual(sealed,{reason:'user-prefix',offset:20});
  assert.deepEqual({reservations,releases,finishes,phase:capture.status().phase},{reservations:1,releases:1,finishes:1,phase:'saved'});
  target.enabledKinds=['unknown'];assert.equal(capture.status().targets[0].reason,'unsupported');
});
test('duplicate or empty adapter registries are rejected before observing a source',()=>{
  const context={workspace:'unused-synthetic-home'};
  for(const adapters of [[],[{kind:'same'},{kind:'same'}]])assert.throws(()=>createInputCapture(context,{adapters}),/Invalid capture adapter registry/);
});
