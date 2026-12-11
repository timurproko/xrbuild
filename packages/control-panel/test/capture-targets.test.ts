import test from 'node:test';
import assert from 'node:assert/strict';
import { InputCaptureTargets, type InputCaptureTargetState } from '../src/capture-targets.ts';
import { RawHandPublicationBroker } from '../src/raw-hand-publications.ts';
import { rawPacket } from './raw-hand.fixture.ts';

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
