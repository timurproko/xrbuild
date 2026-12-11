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
