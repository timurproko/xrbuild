import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { HeadsetStatus } from '../src/headset-adb.ts';
import { HEADSET_WIFI_FIRST, HEADSET_WIFI_WAITING } from '../ui/shared/models/headset-notices.ts';

const ready = (transport: 'usb' | 'wifi' = 'usb'): HeadsetStatus => ({ tools:true, quest:{name:'Quest',transport}, reason:null, problem:false });
const toolsMissing: HeadsetStatus = { tools:false, quest:null, reason:'Install adb', problem:true, setup:{ label:'Android tools' } };
const wait = async (condition:()=>boolean) => { for (let i=0;i<200;i++) { if (condition()) return; await new Promise(r=>setTimeout(r,10)); } assert.fail('device read did not start'); };

async function fixture(t: TestContext, start: HeadsetStatus) {
  const local = new Map<string,string>(), original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{ configurable:true,value:{getItem:(key:string)=>local.get(key),setItem:(key:string,value:string)=>local.set(key,value)} });
  t.after(() => { if (original) Object.defineProperty(globalThis,'localStorage',original); else Reflect.deleteProperty(globalThis,'localStorage'); });
  const requests: Array<{ connection: string | null; answer(status: HeadsetStatus): void; fail(): void }> = [];
  t.mock.method(globalThis, 'fetch', (url: string) => new Promise<Response>((resolve, reject) => requests.push({
    connection: new URL(url, 'http://fixture').searchParams.get('connection'),
    answer: status => resolve(Response.json(status)),
    fail: () => reject(new TypeError('Failed to fetch')),
  })));
  const link = await import(`../ui/features/apps/headset-link.ts?fixture=${encodeURIComponent(t.name)}`) as typeof import('../ui/features/apps/headset-link.ts');
  const seen: Array<HeadsetStatus | null> = [];
  const done = link.watchHeadset(()=>seen.push(link.headsetStatus()));
  t.after(done);
  requests.shift()!.answer(start);
  await wait(()=>!!link.headsetStatus());
  return { link, seen, requests, done };
}

test('polling keeps the known Quest, but a new selection rejects even a late reply for the same cable', async t => {
  const { link, requests, done } = await fixture(t, ready());
  const old = link.refreshHeadsetStatus(), stale = requests.shift()!;
  assert.deepEqual(link.headsetStatus(), ready());
  assert.equal(link.headsetBlocker(), null);
  link.setHeadsetConnection('wifi');
  const wifi = link.refreshHeadsetStatus(), wireless = requests.shift()!;
  link.setHeadsetConnection('cable');
  const current = link.refreshHeadsetStatus(), cable = requests.shift()!;
  stale.answer(ready()); wireless.answer(ready('wifi'));
  await Promise.all([old, wifi]);
  assert.equal(link.headsetStatus(), null);
  assert.ok(link.headsetBlocker());
  cable.answer(ready()); await current;
  assert.equal(link.headsetBlocker(), null);
  done();
  const stop = link.watchHeadset(() => {});
  t.after(stop);
  assert.equal(link.headsetStatus(), null, 'returning to Headset does not reuse an unwatched connection');
  requests.shift()!.answer(ready()); await link.refreshHeadsetStatus();
  assert.deepEqual(link.headsetStatus(), ready());
});

test('a failed cable check does not claim an unplug and repeated failure blocks Play (Cable recovery plan)', async t => {
  const { link, requests } = await fixture(t, ready());
  const miss = async () => {
    const pending = link.refreshHeadsetStatus();
    requests.shift()!.fail();
    await pending;
  };
  const answer = async (status: HeadsetStatus) => {
    const pending = link.refreshHeadsetStatus();
    requests.shift()!.answer(status);
    await pending;
  };
  await miss();
  assert.deepEqual(link.headsetStatus(), ready());
  assert.equal(link.headsetBlocker(), null);
  await answer(ready());
  await miss();
  assert.equal(link.headsetBlocker(), null, 'a successful poll restores the confirmation allowance');
  await miss();
  assert.equal(link.headsetStatus()?.quest?.transport, 'usb');
  assert.equal(link.headsetBlocker(), 'Failed to fetch');
  await answer(ready());
  await answer({ tools: true, quest: null, reason: 'Plug in the Quest with a USB cable and turn on Developer Mode', problem: false });
  assert.equal(link.headsetStatus()?.quest, null);
  assert.match(link.headsetBlocker()!, /Plug in the Quest/);
});

test('a stalled connection check expires, accepts a retry and ignores its late answer', async t => {
  const { link, requests } = await fixture(t, ready());
  t.mock.timers.enable({ apis: ['setTimeout'] });
  link.setHeadsetConnection('wifi');
  const check = link.refreshHeadsetStatus(), stalled = requests.shift()!;
  t.mock.timers.tick(15_000);
  await check;
  assert.match(link.headsetBlocker()!, /timed out/);
  assert.equal(link.headsetStatus()?.quest, null);
  const retry = link.refreshHeadsetStatus();
  requests.shift()!.answer(ready('wifi')); await retry;
  stalled.answer(toolsMissing);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(link.headsetStatus(), ready('wifi'));
});

test('the Android tools row survives pre-install replies until a fresh post-install answer', async t => {
  const start = toolsMissing, { link, seen, requests } = await fixture(t,start);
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

test('a single missing adb reading does not look like the PC tools were removed', async t => {
  const { link, requests } = await fixture(t,ready());
  const read = link.refreshHeadsetStatus();
  requests.shift()!.answer(toolsMissing); await read;
  assert.deepEqual(link.headsetStatus(), ready());
  await new Promise(resolve=>setTimeout(resolve,1_100));
  const confirm = link.refreshHeadsetStatus();
  requests.shift()!.answer(toolsMissing); await confirm;
  assert.deepEqual(link.headsetStatus(), toolsMissing);
});

test('changing connection during PC setup ignores out-of-order results for the old link', async t => {
  const { link, requests } = await fixture(t,toolsMissing);
  const ticket = link.markHeadsetToolsInstalling(true);
  const old = link.refreshHeadsetStatus(), cable = requests.shift()!;
  link.setHeadsetConnection('wifi');
  assert.equal(link.headsetStatus(),null);
  await wait(()=>requests.length===1);
  const wifi=requests.shift()!;
  assert.equal(wifi.connection,'wifi');
  wifi.answer(ready('wifi'));
  await wait(()=>link.headsetStatus()?.quest?.transport==='wifi');
  cable.answer(toolsMissing); await old;
  assert.deepEqual(link.headsetStatus(),ready('wifi'));
  const finish = link.markHeadsetToolsInstalling(false,true,ticket);
  await wait(()=>requests.length===1);
  requests.shift()!.answer(ready('wifi')); await finish;
  assert.deepEqual(link.headsetStatus(),ready('wifi'));
});

test('a remembered Wi-Fi Quest that is not answering leaves Play on; a Quest that was never reached does not', async t => {
  const waiting: HeadsetStatus = { tools: true, quest: null, reason: HEADSET_WIFI_WAITING, problem: false, waiting: true };
  const { link, requests } = await fixture(t, waiting);
  assert.equal(link.headsetBlocker(), null);
  const next = link.refreshHeadsetStatus();
  requests.shift()!.answer({ tools: true, quest: null, reason: HEADSET_WIFI_FIRST, problem: false }); await next;
  assert.equal(link.headsetBlocker(), HEADSET_WIFI_FIRST);
});

test('approved Cable refresh coalesces presses and ignores a late result after choosing WiFi', async t => {
  const disconnected: HeadsetStatus = { tools: true, quest: null, reason: 'Plug in the Quest', problem: false };
  const { link, requests } = await fixture(t, disconnected);
  const first = link.refreshCableConnection(), second = link.refreshCableConnection();
  assert.equal(first, second);
  assert.equal(requests.length, 1);
  const cable = requests.shift()!;
  link.setHeadsetConnection('wifi');
  const wifi = link.refreshHeadsetStatus(), wireless = requests.shift()!;
  wireless.answer(ready('wifi')); await wifi;
  cable.answer(ready()); await first;
  assert.equal(link.headsetStatus()?.quest?.transport, 'wifi');
});
