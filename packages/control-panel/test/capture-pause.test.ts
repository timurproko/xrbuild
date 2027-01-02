import test from 'node:test';
import assert from 'node:assert/strict';
import { HostRunner,sendSetPause } from '../src/host-runner.ts';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function runner(){const r:any=new HostRunner(async()=>[],async()=>{});r.set({projectId:'app',phase:'running',startedMs:1,channelUrl:'ws://fixture/one',paused:false,capture:{epoch:'run-1',enabledKinds:['hands'],changedAtMs:performance.now()}});return r as HostRunner;}
test('native Pause waits for matching retained host acknowledgement, not socket send or a fixed sleep',async()=>{
  let socket:any;class Socket{binaryType='';onopen:any;onmessage:any;onerror:any;sent:any[]=[];closed=false;constructor(){socket=this;queueMicrotask(()=>this.onopen());}send(value:any){this.sent.push(value);}close(){this.closed=true;}reply(paused:boolean,version=2){const bytes=new Uint8Array(17);bytes[0]=19;bytes[1]=version;bytes[16]=Number(paused);this.onmessage({data:bytes.buffer});}}
  let settled=false;const work=sendSetPause('ws://fixture',true,Socket as any).then(()=>{settled=true;});await flush();assert.equal(socket.sent[0][0],107);assert.equal(socket.binaryType,'arraybuffer');assert.equal(settled,false);
  socket.reply(false);socket.reply(true,1);await flush();assert.equal(settled,false);socket.reply(true);await work;assert.equal(socket.closed,true);
});
test('Pause commands serialize and an old acknowledgement cannot mutate a replacement run',async()=>{
  const r=runner();let unblock!:()=>void;const gate=new Promise<void>(resolve=>unblock=resolve),sent:boolean[]=[];
  const send=async(_url:string,value:boolean)=>{sent.push(value);if(value)await gate;};
  const a=r.setPaused(true,send),b=r.setPaused(false,send);await flush();assert.deepEqual(sent,[true]);unblock();await Promise.all([a,b]);assert.deepEqual(sent,[true,false]);assert.equal(r.state().paused,false);
  let release!:()=>void;const old=r.setPaused(true,async()=>new Promise<void>(resolve=>release=resolve));await flush();
  (r as any).startEpoch++;(r as any).set({channelUrl:'ws://fixture/two',paused:false,capture:{epoch:'run-2',enabledKinds:['hands'],changedAtMs:performance.now()}});release();await assert.rejects(old,/retired/);assert.equal(r.state().paused,false);assert.equal(r.captureState()!.targetEpoch,'run-2');
});
test('uncertain native Pause is explicit capture unavailability at the command frontier',async()=>{
  const r=runner(),before=performance.now();await assert.rejects(r.setPaused(true,async()=>{throw new Error('ACK timeout');}),/ACK timeout/);
  const state=r.captureState()!;assert.equal(state.running,true);assert.equal(state.pauseKnown,false);assert.ok(state.changedAtMs>=before);assert.equal(state.paused,false);
});

// Applied Desktop Pause: a real producer on a synthetic authenticated peer, an injected host exchange and timers.
import { DeliveredAppInputBroker, type AppliedPauseResult, type DeliveredTimers } from '../src/delivered-app-input.ts';
import { exchangeAppliedPause, appliedPauseAuthority, type AppliedPauseExchange } from '../src/host-runner.ts';
function applied(){
  let cb:any,wire=0,now=1000;const due=new Map<number,{at:number;run:()=>void}>();let id=0;
  const timers:DeliveredTimers={set:(run,ms)=>{due.set(++id,{at:now+ms,run});return id;},clear:h=>{due.delete(h as number);}};
  const broker=new DeliveredAppInputBroker(()=>now,(_u,_b,c)=>{cb=c;return{close(){}};},timers);
  const producer=broker.createProducer({targetId:'app',runEpoch:'run-1',surfaceId:'surface',url:'https://app.local/index.html',enabledKinds:['mouse','keyboard'],origin:'http://127.0.0.1:5180'});
  producer.attach({version:1,url:'ws://127.0.0.1:1/hands'});
  const send=(value:object)=>{const text=Buffer.from(JSON.stringify(value)),bytes=Buffer.alloc(80+text.length);bytes[0]=25;bytes[1]=1;bytes.writeUInt32LE(++wire,4);Buffer.from(producer.bootstrap.epoch).copy(bytes,16);text.copy(bytes,80);cb.packet(bytes);};
  send({kind:'register',documentEpoch:'doc',documentGeneration:1,focused:true,sourceEpoch:'source',runEpoch:'run-1',surfaceId:'surface',url:'https://app.local/index.html',clock:{offsetMs:5000,uncertaintyMs:0},control:{paused:false,revision:0,commandId:null}});cb.clock(1000,5000,5000,1000);
  const r:any=new HostRunner(async()=>[],async()=>{});r.set({projectId:'app',phase:'running',startedMs:1,channelUrl:'ws://fixture/one',paused:false,capture:{epoch:'run-1',enabledKinds:['mouse','keyboard'],changedAtMs:performance.now()}});r.adoptAppliedPause(producer);
  let sequence=0;const record=(c:any)=>send({kind:'control',phase:'applied',documentEpoch:'doc',sourceEpoch:'source',sequence:++sequence,commandId:c.commandId,revision:c.revision,paused:c.paused,sourceSequences:{mouse:0,keyboard:0},sourceTimeMs:1,observedMs:5001});
  const calls:{type:number;value:any}[]=[];
  const result=(c:any,phase:'applied'|'refused'='applied',extra={}):AppliedPauseResult=>({kind:'control',runEpoch:'run-1',phase,commandId:c.commandId,revision:c.revision,paused:c.paused,documentEpoch:'doc',sourceEpoch:'source',sequence:phase==='applied'?sequence:undefined,...extra});
  return {r:r as HostRunner,producer,broker,record,calls,result,advance(ms:number){now+=ms;for(const [k,t] of [...due])if(t.at<=now){due.delete(k);t.run();}},
    exchange(handler:(type:number,value:any)=>Promise<AppliedPauseResult>):AppliedPauseExchange{return async(_url,type,value,match)=>{calls.push({type,value});const out=await handler(type,value);if(!match(out))throw new Error('unmatched');return out;};}};
}
test('applied Pause and Resume: uncertainty at intent, state only from the matching receipt',async()=>{
  const a=applied();const seen:boolean[]=[];
  const exchange=a.exchange(async(_type,value)=>{seen.push(a.r.captureState()!.pauseKnown);a.record(value);return a.result(value);});
  await a.r.setPaused(true,undefined,exchange);assert.equal(a.r.state().paused,true);assert.equal(a.r.captureState()!.pauseKnown,true);
  await a.r.setPaused(false,undefined,exchange);assert.equal(a.r.state().paused,false);
  assert.deepEqual(seen,[false,false]);assert.deepEqual(a.calls.map(c=>[c.type,c.value.revision,c.value.baseRevision,c.value.paused]),[[108,1,0,true],[108,2,1,false]]);
  assert.deepEqual(a.producer.descriptor!.control,{supported:true,paused:false,known:true,revision:2,commandId:a.calls[1].value.commandId,appliedSequence:2});a.broker.close();
});
test('a lost host result is reconciled by one status query, never by resending',async()=>{
  const a=applied();
  await a.r.setPaused(true,undefined,a.exchange(async type=>{if(type===108)throw new Error('ACK lost');return a.result(a.calls[0].value,'applied',{sequence:1});}));
  assert.deepEqual(a.calls.map(c=>c.type),[108,109]);assert.equal(a.calls[1].value.commandId,a.calls[0].value.commandId);assert.equal(a.r.state().paused,true);assert.equal(a.r.captureState()!.pauseKnown,true);a.broker.close();
});
test('held past the reply: unknown until the in-band applied record, which then reconciles without a resend',async()=>{
  const a=applied();
  await assert.rejects(a.r.setPaused(true,undefined,a.exchange(async()=>{throw new Error('ACK lost');})),/not confirmed/);
  assert.equal(a.r.captureState()!.pauseKnown,false);assert.equal(a.r.state().paused,false);a.advance(1500);
  a.record(a.calls[0].value);assert.equal(a.r.captureState()!.pauseKnown,true);assert.equal(a.r.state().paused,true);
  assert.deepEqual(a.calls.map(c=>c.type),[108,109]);assert.equal(a.producer.descriptor!.available,true);a.broker.close();
});
test('a newer command waits for the one in flight, and a refusal keeps the host applied state',async()=>{
  const a=applied();let release!:(r:AppliedPauseResult)=>void;
  const first=a.r.setPaused(true,undefined,a.exchange(type=>type===108?new Promise(r=>release=r):Promise.reject(new Error('unexpected'))));
  await flush();const second=a.r.setPaused(false,undefined,a.exchange(async(_type,value)=>{a.record(value);return a.result(value);}));
  await flush();await flush();assert.deepEqual(a.calls.map(c=>c.type),[108],'The second call sent nothing while the first edge was in flight');
  release(a.result(a.calls[0].value,'refused',{reason:'revision',applied:{paused:false,revision:0,commandId:null}}));await assert.rejects(first,/refused/);
  await second;assert.equal(a.producer.uncertain,false);assert.deepEqual(a.calls.map(c=>[c.type,c.value.revision,c.value.paused]),[[108,1,true],[108,1,false]]);
  assert.equal(a.r.state().paused,false);assert.equal(a.r.captureState()!.pauseKnown,true);a.broker.close();
});
test('two un-awaited Pause calls after observation retired apply in order and leave the panel state equal to the host',async()=>{
  const a=applied();a.producer.close('invalid-input');
  // A host whose hook applies one edge at a time: a command arriving while one is in flight is refused as pending.
  let host={paused:false,revision:0,commandId:null as string|null},inFlight=false;
  const exchange=a.exchange(async(type,value)=>{
    if(type===109)return {kind:'control',runEpoch:'run-1',phase:'status',status:'current',applied:{...host},documentEpoch:'doc',sourceEpoch:'source'};
    if(inFlight)return a.result(value,'refused',{reason:'pending',applied:{...host},sequence:undefined});
    if(value.baseRevision!==host.revision)return a.result(value,'refused',{reason:'revision',applied:{...host},sequence:undefined});
    inFlight=true;await new Promise(r=>setTimeout(r,20));inFlight=false;host={paused:value.paused,revision:value.revision,commandId:value.commandId};
    return a.result(value,'applied',{sequence:null});
  });
  const outcomes=await Promise.all([a.r.setPaused(true,undefined,exchange),a.r.setPaused(false,undefined,exchange)].map(w=>w.then(()=>'resolved',(e:Error)=>e.message)));
  assert.deepEqual(outcomes,['resolved','resolved']);
  assert.deepEqual(host,{paused:false,revision:2,commandId:a.calls.at(-1)!.value.commandId});
  assert.equal(a.r.state().paused,host.paused,'The panel state disagrees with the app');assert.equal(a.r.captureState()!.pauseKnown,true);a.broker.close();
});
test('unconfirmed past five seconds retires observation, not the run; later commands still use receipts',async()=>{
  const a=applied();
  await assert.rejects(a.r.setPaused(true,undefined,a.exchange(async()=>{throw new Error('lost');})),/not confirmed/);a.advance(5000);
  assert.equal(a.producer.descriptor!.available,false);assert.equal(a.producer.descriptor!.reason,'control-unconfirmed');assert.equal(a.broker.sources().sources.length,0);
  assert.equal(a.r.state().phase,'running');assert.equal(a.r.captureState()!.pauseKnown,false);
  const first=a.calls[0].value;
  await a.r.setPaused(false,undefined,a.exchange(async(type,value)=>type===109?(value.commandId?{kind:'control',runEpoch:'run-1',phase:'status',status:'unknown',commandId:value.commandId,applied:{paused:false,revision:0,commandId:null}}:{kind:'control',runEpoch:'run-1',phase:'status',status:'current',applied:{paused:false,revision:0,commandId:null},documentEpoch:'doc',sourceEpoch:'source'}):{kind:'control',runEpoch:'run-1',phase:'applied',commandId:value.commandId,revision:value.revision,paused:value.paused,documentEpoch:'doc',sourceEpoch:'source',sequence:null}));
  assert.deepEqual(a.calls.slice(2).map(c=>[c.type,!!c.value.commandId,c.value.documentEpoch,c.value.sourceEpoch,c.value.revision]),[[109,true,undefined,undefined,undefined],[109,false,undefined,undefined,undefined],[108,true,'doc','source',1]]);
  assert.ok(a.calls.slice(2).every(c=>c.value.authority===appliedPauseAuthority(a.producer.bootstrap.token)),'Every command and query carries the panel authority');
  assert.notEqual(a.calls[4].value.commandId,first.commandId);assert.equal(a.r.state().paused,false);assert.equal(a.r.captureState()!.pauseKnown,true);a.broker.close();
});
test('the applied exchange encodes a versioned command and ignores retained or other commands\' results',async()=>{
  let socket:any;class Socket{binaryType='';onopen:any;onmessage:any;onerror:any;sent:any[]=[];closed=false;constructor(){socket=this;queueMicrotask(()=>this.onopen());}send(v:any){this.sent.push(v);}close(){this.closed=true;}reply(value:object,type=20){const text=Buffer.from(JSON.stringify(value)),bytes=new Uint8Array(16+text.length);bytes[0]=type;bytes[1]=2;bytes.set(text,16);this.onmessage({data:bytes.buffer});}}
  let settled:any=null;const work=exchangeAppliedPause('ws://fixture',108,{commandId:'c2',revision:2},r=>r.commandId==='c2'&&r.revision===2,Socket as any).then(v=>{settled=v;});await flush();
  assert.equal(socket.sent[0][0],108);assert.equal(socket.sent[0][1],2);assert.deepEqual(JSON.parse(Buffer.from(socket.sent[0].subarray(16)).toString()),{commandId:'c2',revision:2});
  socket.reply({kind:'control',phase:'applied',commandId:'c1',revision:1});socket.reply({kind:'control',phase:'applied',commandId:'c2',revision:2},19);await flush();assert.equal(settled,null);
  socket.reply({kind:'control',phase:'applied',commandId:'c2',revision:2});await work;assert.equal(settled.commandId,'c2');assert.equal(socket.closed,true);
});
test('a retired source learns the hook\'s current document from the host before commanding it',async()=>{
  const a=applied();a.producer.close('invalid-input');
  await a.r.setPaused(true,undefined,a.exchange(async(type,value)=>type===109?{kind:'control',runEpoch:'run-1',phase:'status',status:'current',applied:{paused:false,revision:4,commandId:'c4'},documentEpoch:'doc-next',sourceEpoch:'source-next'}:{kind:'control',runEpoch:'run-1',phase:'applied',commandId:value.commandId,revision:value.revision,paused:value.paused,documentEpoch:'doc-next',sourceEpoch:'source-next',sequence:null}));
  assert.deepEqual(a.calls.map(c=>[c.type,c.value.documentEpoch,c.value.revision,c.value.baseRevision]),[[109,undefined,undefined,undefined],[108,'doc-next',5,4]]);
  assert.equal(a.r.state().paused,true);assert.equal(a.r.captureState()!.pauseKnown,true);
  await assert.rejects(a.r.setPaused(false,undefined,a.exchange(async()=>({kind:'control',runEpoch:'run-1',phase:'status',status:'current',applied:{paused:true,revision:5,commandId:'x'},documentEpoch:null,sourceEpoch:null}))),/no registered document/);
  a.broker.close();
});

// Intent (XR2-979 review): an Intel-only PC's refusal comes from the running host's status and reaches Start, whatever formats are offered.
test('a running host that reports Video off carries its reason to Start, and an older host reports it was built before video', async () => {
  const r: any = new HostRunner(async () => [], async () => {});
  r.host = { pid: 1 };
  r.set({ projectId: 'app', phase: 'running', startedMs: 1, status: { videoCapture: true } });
  assert.equal(r.videoAvailability(), null);
  const intel = 'Intel Quick Sync recording is not available in this release.';
  r.set({ status: { videoCapture: false, videoOff: intel } });
  assert.equal(r.videoAvailability(), intel);
  assert.throws(() => r.startHostVideo('C:/clips/a.mp4', 'h264', r.videoOwner(), 'id'), /Intel Quick Sync/);
  r.set({ status: {} });
  assert.match(r.videoAvailability(), /built before video recording/);
});
