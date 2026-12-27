import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { HeadsetStatus } from '../src/headset-adb.ts';

const ready = (deviceId = 'quest-1'): HeadsetStatus => ({ tools:true, quest:{name:'Quest',transport:'usb'}, deviceId, reason:null, problem:false });
const missing = (deviceId = 'quest-1'): HeadsetStatus => ({ ...ready(deviceId), reason:'Install runtime', problem:true,
  setup:{ label:'Runtime', deviceRuntime:deviceId } });
const toolsMissing: HeadsetStatus = { tools:false, quest:null, reason:'Install adb', problem:true, setup:{ label:'Android tools' } };
const wait = async (condition:()=>boolean) => { for (let i=0;i<200;i++) { if (condition()) return; await new Promise(r=>setTimeout(r,10)); } assert.fail('device read did not start'); };

async function fixture(t: TestContext, start: HeadsetStatus) {
  const local = new Map<string,string>(), original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{ configurable:true,value:{getItem:(key:string)=>local.get(key),setItem:(key:string,value:string)=>local.set(key,value)} });
  t.after(() => { if (original) Object.defineProperty(globalThis,'localStorage',original); else Reflect.deleteProperty(globalThis,'localStorage'); });
  const requests: Array<{ connection:string | null; answer(status:HeadsetStatus):void }> = [];
  t.mock.method(globalThis,'fetch',(url:string) => new Promise(resolve => requests.push({ connection:new URL(url,'http://fixture').searchParams.get('connection'), answer:s=>resolve(Response.json(s)) })));
  const link = await import(`../ui/features/apps/headset-link.ts?fixture=${encodeURIComponent(t.name)}`) as typeof import('../ui/features/apps/headset-link.ts');
  const seen: Array<HeadsetStatus | null> = [];
  const done = link.watchHeadset(()=>seen.push(link.headsetStatus()));
  t.after(done);
  requests.shift()!.answer(start);
  await wait(()=>!!link.headsetStatus());
  return { link, seen, requests };
}

for (const start of [missing(),toolsMissing]) test(`the ${start.setup!.label} row survives pre-install replies until a fresh post-install answer`, async t => {
  const { link, seen, requests } = await fixture(t,start);
  const ticket = link.markHeadsetToolsInstalling(true);
  const alreadyInstalled = link.refreshHeadsetStatus();
  requests.shift()!.answer(ready());
  await alreadyInstalled;
  assert.deepEqual(link.headsetStatus(),start,'a poll that sees completion before the job ends cannot hide Install');
  const late = link.refreshHeadsetStatus(), stale = requests.shift()!;
  const finish = link.markHeadsetToolsInstalling(false,true,ticket);
  await wait(()=>requests.length===1);
  const first = requests.shift()!;
  stale.answer(start); await late;
  assert.deepEqual(link.headsetStatus(),start,'the row remains busy until the fresh check');
  first.answer(start); // stale adb answer after confirmed install; it takes a second fresh check to show Install again.
  await wait(()=>requests.length===1);
  assert.deepEqual(link.headsetStatus(),start);
  requests.shift()!.answer(ready());
  await finish;
  assert.deepEqual(link.headsetStatus(),ready());
  const firstReady = seen.findIndex(state=>state?.problem===false);
  assert.ok(firstReady>0 && seen.slice(firstReady).every(state=>state?.problem===false),'exactly one visible transition');
});

test('a different headset discovered on the same connection does not inherit the busy install row', async t => {
  const { link, requests } = await fixture(t,missing());
  const ticket = link.markHeadsetToolsInstalling(true);
  const read = link.refreshHeadsetStatus();
  requests.shift()!.answer(ready('quest-2')); await read;
  assert.deepEqual(link.headsetStatus(), ready('quest-2'));
  const finish = link.markHeadsetToolsInstalling(false,false,ticket);
  requests.shift()!.answer(missing('quest-2')); await finish;
  assert.deepEqual(link.headsetStatus(), ready('quest-2'), 'a single missing reply cannot look like uninstall');
  await new Promise(resolve=>setTimeout(resolve,1_100));
  const confirm = link.refreshHeadsetStatus();
  requests.shift()!.answer(missing('quest-2')); await confirm;
  assert.deepEqual(link.headsetStatus(), missing('quest-2'));
});

test('changing connection during installs ignores out-of-order results for the old device', async t => {
  const { link, requests } = await fixture(t,missing());
  const ticket = link.markHeadsetToolsInstalling(true);
  const old = link.refreshHeadsetStatus(), cable = requests.shift()!;
  link.setHeadsetConnection('wifi');
  assert.equal(link.headsetStatus(),null);
  await wait(()=>requests.length===1);
  const wifi=requests.shift()!;
  assert.equal(wifi.connection,'wifi');
  wifi.answer(ready('quest-2'));
  await wait(()=>link.headsetStatus()?.deviceId==='quest-2');
  cable.answer(missing()); await old;
  assert.deepEqual(link.headsetStatus(),ready('quest-2'));
  const finish = link.markHeadsetToolsInstalling(false,true,ticket);
  await wait(()=>requests.length===1);
  requests.shift()!.answer(ready('quest-2')); await finish;
  assert.deepEqual(link.headsetStatus(),ready('quest-2'));
});
