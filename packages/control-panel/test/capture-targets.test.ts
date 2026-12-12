import test from 'node:test';
import assert from 'node:assert/strict';
import { InputCaptureTargets, type InputCaptureTargetState } from '../src/capture-targets.ts';
import { RawHandPublicationBroker } from '../src/raw-hand-publications.ts';
import { rawPacket } from './raw-hand.fixture.ts';
import { DeliveredAppInputBroker } from '../src/delivered-app-input.ts';

test('capture discovery binds policy, epochs and explicit QPC mapping without acquiring input',()=>{
  let now=1000;const raw=new RawHandPublicationBroker(()=>now,()=>({close(){}}));
  let target:InputCaptureTargetState={targetId:'app',targetEpoch:'run-1',sessionId:'run-1',headerId:'header-1',kind:'app',running:true,paused:false,changedAtMs:1000,enabledKinds:['hands','keyboard']};
  const targets=new InputCaptureTargets(raw,()=>[target],()=>now),abort=new AbortController(),cap=targets.capability(abort);
  try{
    assert.deepEqual(cap.snapshot().targets[0].sources,[]);assert.equal(raw.sources().sources.length,0,'discovery creates no producer');
    const producer=raw.createProducer({targetId:'app',sessionId:'run-1',kind:'app',origin:'http://127.0.0.1:33333',sources:[{owner:'core',id:'fixture',runtimeName:'fixture',version:'1.2.3'}]});
    producer.attach({version:1,url:'ws://127.0.0.1:33334/hands',sources:['fixture']});producer.running();producer.clock(1000,100,100,1000);producer.accept(rawPacket(producer,1));
    const snapshot=cap.snapshot();assert.deepEqual(snapshot.targets[0].enabledKinds,['hands','keyboard']);assert.equal(snapshot.targets[0].sources[0].eligible,true);assert.equal(snapshot.targets[0].sources[0].providerVersion,'1.2.3');assert.deepEqual(snapshot.targets[0].sources[0].clockMapping,{offsetMs:900,uncertaintyMs:0});
    snapshot.targets[0].enabledKinds.length=0;assert.equal(cap.snapshot().targets[0].enabledKinds.length,2,'owned metadata snapshots');
    now=1100;target={...target,paused:true,changedAtMs:now};assert.equal(cap.snapshot().targets[0].paused,true);
    target={...target,targetEpoch:'run-2',sessionId:'run-2'};assert.equal(cap.snapshot().targets[0].sources.length,0,'old source cannot attach to replacement run');
    let updates=0;cap.subscribe(()=>updates++);assert.equal(updates,1);abort.abort();assert.throws(()=>cap.snapshot(),/retired/);assert.throws(()=>cap.subscribe(()=>{}),/retired/);
  }finally{targets.close();raw.close();}
});

test('capture snapshots join only the actual managed run and retain current document/surface identity',()=>{
  const raw=new RawHandPublicationBroker(()=>1000,()=>({close(){}})),digital=new DeliveredAppInputBroker(()=>1000);
  let target:InputCaptureTargetState={targetId:'app',targetEpoch:'run',sessionId:'run',headerId:'header',kind:'app',running:true,paused:false,changedAtMs:1000,enabledKinds:['hands','mouse']};
  const targets=new InputCaptureTargets(raw,()=>[target],()=>1000,digital),owner=new AbortController(),cap=targets.capability(owner);
  const producer=digital.createProducer({targetId:'app',runEpoch:'run',surfaceId:'approved-child',url:'https://app.local/',enabledKinds:['mouse','hands'],origin:'http://127.0.0.1:33333'});
  // Synthetic internal producer metadata; the real broker's registration/route validation is covered separately.
  producer.descriptor={sourceId:'digital',sourceEpoch:'source',documentEpoch:'doc',runEpoch:'run',targetId:'app',surfaceId:'approved-child',captureReady:true,captureStage:'document-dispatch',supportedKinds:['mouse'],documentGeneration:1,initialState:{known:false},documentClock:{offsetMs:0,uncertaintyMs:0},enabledKinds:['mouse','hands'],available:true,reason:'',focused:true,lastSequence:0,clockMapping:{offsetMs:0,uncertaintyMs:0},control:{supported:true,known:true,paused:false,revision:0,commandId:null,appliedSequence:null}};
  try{
    let updates=0;cap.subscribe(()=>updates++);digital.changed();assert.equal(updates,2);
    const source=cap.snapshot().targets[0].deliveredSources![0];assert.equal(source.documentEpoch,'doc');assert.equal(source.surfaceId,'approved-child');assert.deepEqual(source.supportedKinds,['mouse']);
    source.surfaceId='mutated';assert.equal(cap.snapshot().targets[0].deliveredSources![0].surfaceId,'approved-child','owned snapshots');
    target={...target,targetEpoch:'next',sessionId:'next'};assert.deepEqual(cap.snapshot().targets[0].deliveredSources,[]);
    target={...target,targetEpoch:'run',sessionId:'run',targetId:'foreign'};assert.deepEqual(cap.snapshot().targets[0].deliveredSources,[]);
    target={...target,targetId:'app',kind:'hands'};assert.deepEqual(cap.snapshot().targets[0].deliveredSources,[],'Hands is never a mouse target');
    owner.abort();const before=updates;digital.changed();assert.equal(updates,before);
  }finally{targets.close();raw.close();digital.close();}
});
