import assert from 'node:assert/strict';
import test from 'node:test';
import { SettingsWriter } from '../ui/services/settings-writer.js';

test('opt-in live changes roll back to the last authoritative snapshot after failure',async()=>{
  const original={name:'Server',inputs:['mouse'],headset:{controllers:true}};let reverted:any;
  const writer=new SettingsWriter({read:async()=>({manifest:structuredClone(original)}),write:async()=>{throw Error('refused');},rolledBack:(_id:string,m:any,e:Error)=>{reverted={m,e:e.message};}});
  await writer.enqueue('app',original,{...original,headset:{controllers:false}},{rollbackOnError:true});
  assert.deepEqual(reverted,{m:original,e:'refused'});assert.equal(writer.entry('app').edits.size,0);assert.equal(writer.entry('app').error,null);
  assert.deepEqual(writer.overlay('app',original),original);
});

test('failed live changes discard queued live intent but retain unrelated recoverable edits',async()=>{
  const original={name:'Server',inputs:[] as string[]};let release!:()=>void,started!:()=>void,reverted:any,refuse=true,current=structuredClone(original);
  const gate=new Promise<void>(r=>release=r),entered=new Promise<void>(r=>started=r);
  const writer=new SettingsWriter({read:async()=>({manifest:structuredClone(current)}),write:async(_id:string,m:any)=>{if(refuse){started();await gate;throw Error('refused');}current=structuredClone(m);return{manifest:m};},rolledBack:(_id:string,m:any)=>{reverted=m;}});
  const saving=writer.enqueue('app',original,{...original,inputs:['mouse']},{rollbackOnError:true});await entered;
  writer.enqueue('app',{...original,inputs:['mouse']},{...original,inputs:['keyboard']},{rollbackOnError:true});
  writer.enqueue('app',original,{...original,name:'Edited'});release();await saving;
  assert.deepEqual(reverted,{name:'Edited',inputs:[]});assert.equal(writer.entry('app').edits.size,1);assert.match(writer.entry('app').error.message,/refused/);
  refuse=false;await writer.retry('app');assert.deepEqual(current,{name:'Edited',inputs:[]},'retry cannot resurrect failed input choices');
});

test('a failed read before a retry keeps the queued intent and reports the read error',async()=>{
  let fail=false;const failure=Error('offline');
  const writer=new SettingsWriter({read:async()=>{if(fail)throw failure;return{manifest:{inputs:['keyboard']}};},write:async()=>{throw Error('unused');}});
  await writer.enqueue('app',{inputs:[]},{inputs:['mouse']});
  assert.match(writer.entry('app').error.message,/inputs changed in another editor/);
  fail=true;await writer.retry('app');
  assert.equal(writer.entry('app').error,failure);assert.deepEqual(writer.overlay('app',{inputs:['keyboard']}),{inputs:['mouse']});
});
