import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { PanelExtensions } from '../src/panel-extensions.ts';
import { InputCaptureTargets } from '../src/capture-targets.ts';
import { InputActivityRegistry } from '../src/recorded-input.ts';
import { REPO } from '../src/env.ts';
import { rawPacket } from './raw-hand.fixture.ts';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { HandSessions } from '../src/hand-session.ts';
import { RecordedInputBroker } from '../src/recorded-input.ts';
import { RawHandPublicationBroker, type RawProducer } from '../src/raw-hand-publications.ts';
import { createHandsSession } from '../ui/features/hands/hands-session.js';
import { handProfile } from '@app/runtime/core';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
const delay = (ms = 5) => new Promise<void>(r => setTimeout(r, ms));
const selection = { provider: { owner: 'core', id: 'simulated' }, revision: 'a'.repeat(64), registryRevision: 'registry' };
async function until(check: () => boolean) { for (let i = 0; i < 200; i++) { if (check()) return; await delay(); } assert.fail('Lifecycle transition did not settle'); }
/** OS/ABI coverage lives in native tests; these fakes make every service await/deadline controllable. */
async function fixture(t: any, heartbeatMs = 1000000, rawPublications?: RawHandPublicationBroker, recordedInputs?: RecordedInputBroker) {
  let now = 0, origin = '', acquired = 0, released = 0, reserved = 0, reservationClosed = 0, bootstraps = 0;
  let mode = 'running', finishPrepare: any, finishReserve: any;
  let extensions: PanelExtensions | null = null, captureTargets: InputCaptureTargets | null = null, home: string | null = null;
  t.mock.method(performance, 'now', () => now);
  const children: any[] = [], sockets: any[] = [], statuses: any[] = [], activity: string[] = [], captures: any[] = [];
  const prepared = { workerExe: 'fixture/xrb-provider-session.exe', helperExe: 'fixture/xrb-acquisition.exe', runtimeName: 'simulated', config: {}, source: { owner: 'core', id: 'simulated', label: 'Synthetic', version: '1' }, profile: handProfile(), revision: selection.revision };
  const reservation = () => ({ ticket: 'b'.repeat(64), async handoff() {}, async close() { reservationClosed++; } });
  const service = new HandSessions({ origin: () => origin, platform: 'win32', heartbeatMs, rawPublications, recordedInputs, captureChanged:()=>{captures.push(service.captureState());captureTargets?.changed();}, activity: (level, text) => { activity.push(`${level}: ${text}`); },
    acquire: () => { acquired++; return () => { released++; }; },
    prepare: async () => mode === 'preparing' ? new Promise(r => { finishPrepare = () => r(prepared); }) : prepared,
    reserve: (async () => { reserved++; return mode === 'reserving' ? new Promise(r => { finishReserve = () => r(reservation()); }) : reservation(); }) as any,
    spawn: (() => {
      const child: any = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.closed = false; child.killed = 0;
      child.exit = () => { if (!child.closed) { child.closed = true; child.stdout.end(); child.stderr.end(); child.emit('close', 0, null); } };
      child.stdin = new Writable({ write(_data, _encoding, callback) {
        const body = JSON.parse(_data.toString());
        if (body.rawObserver) { child.bootstrap = body; child.stdout.write('@provider ' + JSON.stringify({ phase: 'raw-observer', version: 1, url: 'ws://127.0.0.1:2223/hands', sources: ['simulated'] }) + '\n'); }
        if (mode !== 'starting') child.stdout.write('@provider ' + JSON.stringify({ phase: 'running', url: 'ws://127.0.0.1:2222/hands' }) + '\n'); callback();
      } });
      child.stdin.on('finish', () => { if (!['hang-stop', 'join-pending'].includes(mode)) child.exit(); }); child.kill = () => { child.killed++; child.exit(); };
      children.push(child); return child;
    }) as any,
  });
  const server = http.createServer((req, res) => { void (async()=>{if(extensions&&await extensions.handle(req,res))return;await service.handle(req,res);})().catch(e => { res.writeHead(e.status ?? 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message, details: e.details })); }); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); origin = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = async (action: string, body: object, capability = '') => {
    const response = await fetch(origin + '/api/hands/session' + action, { method: 'POST', headers: { origin, 'sec-fetch-site': 'same-origin', 'x-ds-hands': '1', authorization: `Bearer ${capability}` }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const client = (intercept?: (url: string, next: () => Promise<Response>) => Promise<Response>, options: object = {}) => {
    const view = { active: false, replaying: false, frozen:false,setFrozen(value:boolean){this.frozen=value;}, profile: handProfile(), clears: 0, async setProfile(p: any) { this.profile = p; return true; }, beginSession() { this.active = true; return true; }, clearSession() { this.active = false; this.clears++; }, clearHands() {}, pushFrame() { return true; } };
    class Socket { readyState = 1; constructor() { sockets.push(this); } close() {} send() {} }
    const session = createHandsSession({ view, Socket, decode: () => null, frame: () => 1, cancel: () => {}, onStatus: (s: any) => statuses.push(s),
      fetcher: (url: string, options: any) => { if (url.endsWith('/bootstrap')) bootstraps++; const next = () => fetch(origin + url, { ...options, headers: { ...options.headers, origin, 'sec-fetch-site': 'same-origin' } }); return intercept ? intercept(url, next) : next(); }, ...options });
    return { session, view };
  };
  return { service, call, client, children, sockets, statuses, activity, captures,
    set mode(value: string) { mode = value; }, advance(ms: number) { now += ms; },
    get acquired() { return acquired; }, get released() { return released; }, get reserved() { return reserved; }, get reservationClosed() { return reservationClosed; }, get bootstraps() { return bootstraps; },
    finishPrepare() { finishPrepare?.(); }, finishReserve() { finishReserve?.(); },
    async recorder(broker: RawHandPublicationBroker){
      home=await temporaryDirectory(t,{prefix:'pause-owner'});const profile=process.env.USERPROFILE;process.env.USERPROFILE=await temporaryDirectory(t,{prefix:'pause-profile'});t.after(()=>{process.env.USERPROFILE=profile;});
      captureTargets=new InputCaptureTargets(broker,()=>{const state=service.captureState();return state?[state]:[];});
      const activities=new InputActivityRegistry();extensions=new PanelExtensions(REPO,home,scope=>({inputCaptureTargetsV1:captureTargets!.capability(scope),rawHandPublicationsV1:broker.capability(scope),inputActivityV1:activities.capability(scope)}));
      assert.ok((await extensions.status()).extensions.some(e=>e.key==='bundled:hand-recorder'));
      return async(action='state',body?:object)=>{const response=await fetch(origin+'/api/panel-extensions/bundled%3Ahand-recorder/'+action,{method:body?'POST':'GET',headers:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));return result;};
    },
    async close() { mode = 'running'; children.forEach(c => c.exit()); await extensions?.close();captureTargets?.close();await service.close();await new Promise<void>(r => server.close(() => r())); },
  };
}
test('acknowledged Hands Pause is owner-bound and visible to capture independently of frames',async t=>{
  const f=await fixture(t);
  try{
    const owner=(await f.call('/bootstrap',{})).body.capability,other=(await f.call('/bootstrap',{})).body.capability;
    const started=await f.call('',selection,owner),sessionId=started.body.sessionId;f.advance(100);
    assert.equal((await f.call('/pause',{sessionId,paused:true},other)).status,403);
    assert.equal((await f.call('/pause',{sessionId:'old',paused:true},owner)).status,403);
    assert.equal(f.service.captureState()!.paused,false);
    const paused=(await f.call('/pause',{sessionId,paused:true,commandId:'pause-1',baseRevision:0},owner)).body;
    assert.equal(paused.paused,true);assert.equal(f.service.captureState()!.pauseKnown,false);
    assert.equal((await f.call('/pause-applied',{sessionId,paused:true,commandId:'pause-1',revision:paused.pauseRevision},other)).status,403);
    assert.equal((await f.call('/pause-applied',{sessionId,paused:true,commandId:'pause-1',revision:paused.pauseRevision},owner)).body.pauseKnown,true);assert.equal(f.service.captureState()!.changedAtMs,100);
    f.advance(60000);assert.equal(f.service.captureState()!.paused,true);
    const resumed=(await f.call('/pause',{sessionId,paused:false,commandId:'resume-2',baseRevision:1},owner)).body;
    assert.equal(resumed.paused,false);assert.equal(f.service.captureState()!.pauseKnown,false);
    assert.equal((await f.call('/pause-applied',{sessionId,paused:false,commandId:'resume-2',revision:resumed.pauseRevision},owner)).body.pauseKnown,true);assert.equal(f.service.captureState()!.changedAtMs,60100);
    assert.deepEqual(f.captures.filter(s=>s.pauseKnown).slice(-2).map(s=>s.paused),[true,false],'both acknowledged edges publish, even without a poll or frame');
    assert.equal(f.acquired,1);assert.equal(f.released,0);
    await f.call('/stop',{sessionId},owner);assert.equal(f.service.captureState()!.running,false);
  }finally{await f.close();}
});
test('Hands page changes its local Pause only after backend acknowledgement',async t=>{
  const f=await fixture(t),client=f.client();
  try{await client.session.start(selection);await client.session.setPaused(true);assert.equal(client.session.paused,true);assert.equal(f.service.captureState()!.paused,true);await client.session.setPaused(false);assert.equal(client.session.paused,false);await client.session.stop();}
  finally{client.session.dispose();await f.close();}
});

for(const paused of [true,false])test(`lost applied Hands ${paused?'Pause':'Resume'} reply reconciles the same owned viewport`,async t=>{
  const f=await fixture(t);let lose=false,pauseCalls=0;
  const {session,view}=f.client(async(url,next)=>{if(url.endsWith('/pause'))pauseCalls++;const response=await next();if(lose&&url.endsWith('/pause'))throw new Error('Synthetic lost control reply');return response;});
  try{
    await session.start(selection);if(!paused)await session.setPaused(true);lose=true;pauseCalls=0;
    await session.setPaused(paused);assert.equal(pauseCalls,1,'an uncertain write is never replayed');assert.equal(session.paused,paused);assert.equal(view.frozen,paused);assert.equal(f.service.captureState()!.paused,paused);
    await session.status();await delay(1100);assert.equal(session.paused,paused);assert.equal(view.frozen,paused);assert.equal(f.acquired,1);assert.equal(f.released,0);
  }finally{session.dispose();await f.close();}
});
for(const paused of [true,false])test(`held lost ${paused?'Pause':'Resume'} reconciliation cannot advance the real recorder or trust the pending control`,async t=>{
  const broker=new RawHandPublicationBroker(()=>performance.now(),()=>({close(){}}));let producer!:RawProducer;const create=broker.createProducer.bind(broker);broker.createProducer=info=>(producer=create(info));
  // The page's once-a-second heartbeat also reads status, so more than one read can be held: release lets every one go.
  const f=await fixture(t,1000000,broker);let lose=false,held=false;const holds:(()=>void)[]=[];const release=()=>holds.splice(0).forEach(resume=>resume());
  const {session,view}=f.client(async(url,next)=>{const response=await next();if(lose&&url.endsWith('/pause'))throw new Error('Synthetic lost control reply');if(lose&&url.endsWith('/status')){held=true;await new Promise<void>(resolve=>holds.push(resolve));}return response;}, { Socket: ClockedViewportSocket });
  try{
    await session.start(selection);f.advance(100);producer.clock(100,100,100,100);producer.accept(rawPacket(producer,1,100));
    const recorder=await f.recorder(broker),target=f.service.captureState()!;await recorder('capture-start',{commandId:'held-control',headerId:target.headerId,targetEpoch:target.targetEpoch});
    f.advance(100);producer.accept(rawPacket(producer,2,200));await delay(5);
    // This continuation case needs a strictly pre-frontier sample; exact ties must seal a prefix.
    f.advance(1);if(!paused)await session.setPaused(true);
    f.advance(100);lose=true;const work=session.setPaused(paused);await until(()=>held);
    assert.equal(f.service.captureState()!.pauseKnown,false);assert.equal(view.frozen,!paused);
    const before=(await recorder()).capture.take.elapsedMs;f.advance(1000);producer.accept(rawPacket(producer,3,1300));await delay(30);
    const pending=(await recorder()).capture;assert.equal(pending.phase,'recording');assert.equal(pending.take.pauseKnown,false);assert.equal(pending.take.elapsedMs,before);assert.equal(view.frozen,!paused,'consumer still has the opposite state while reconciliation is held');
    lose=false;release();await work;assert.equal(f.service.captureState()!.pauseKnown,true);assert.equal(view.frozen,paused);assert.equal((await recorder()).capture.take.elapsedMs,before,'ACK cannot repair the interval by counting it retrospectively');
    if(paused)await session.setPaused(false);f.advance(50);await delay(30);assert.equal((await recorder()).capture.take.elapsedMs,before+50);
  }finally{lose=false;release();session.dispose();await f.close();broker.close();}
});
// The recorder's raw clock does not satisfy the viewport's separate socket handshake.
class ClockedViewportSocket {
  readyState = 1;
  onopen?: () => void;
  onmessage?: (event: { data: ArrayBuffer }) => void;
  constructor() { queueMicrotask(() => this.onopen?.()); }
  close() { this.readyState = 3; }
  send(data: Uint8Array | ArrayBuffer) {
    if (!(data instanceof ArrayBuffer) || data.byteLength !== 9) return;
    const ping = new DataView(data);
    if (ping.getUint8(0) !== 111) return;
    const sentAt = ping.getFloat64(1, true);
    const reply = new DataView(new ArrayBuffer(40));
    reply.setUint8(0, 22);
    reply.setUint8(1, 2);
    for (const offset of [8, 16, 24, 32]) reply.setFloat64(offset, sentAt, true);
    this.onmessage?.({ data: reply.buffer });
  }
}

// OpenSpec hand-recorder: both uncertain edges and frontier equality.
for (const admittedOffset of [4, 5, 6]) {
  const beforeFrontier = admittedOffset < 5;
  test(`real HTTP Pause ${beforeFrontier ? 'preserves' : 'excludes'} admitted offset ${admittedOffset} at the exclusive frontier 5`, async t => {
    const broker = new RawHandPublicationBroker(() => performance.now(), () => ({ close() {} }));
    let producer!: RawProducer;
    const create = broker.createProducer.bind(broker);
    broker.createProducer = info => producer = create(info);
    const f = await fixture(t, 1000000, broker);
    const statusHeld = Promise.withResolvers<void>(), releaseStatus = Promise.withResolvers<void>();
    let holdReads = false, lostPauseReply = false;
    const { session } = f.client(async (url, next) => {
      const response = await next();
      if (holdReads && url.endsWith('/pause')) {
        lostPauseReply = true;
        throw new Error('Lost control reply');
      }
      if (holdReads && (url.endsWith('/status') || url.endsWith('/heartbeat'))) {
        if (lostPauseReply && url.endsWith('/status')) statusHeld.resolve();
        await releaseStatus.promise;
      }
      return response;
    }, { Socket: ClockedViewportSocket });
    try {
      await session.start(selection);
      f.advance(100);
      producer.clock(100, 100, 100, 100);
      producer.accept(rawPacket(producer, 1, 100));
      const recorder = await f.recorder(broker), target = f.service.captureState()!;
      const { take } = await recorder('capture-start', { commandId: 'frontier-neighbour', headerId: target.headerId, targetEpoch: target.targetEpoch });
      producer.accept(rawPacket(producer, 2, 100 + admittedOffset));
      f.advance(5);
      holdReads = true;
      const control = session.setPaused(true);
      const reconciling = await Promise.race([statusHeld.promise.then(() => true), control.then(() => false)]);
      assert.ok(reconciling, 'Pause must wait for reconciliation');
      assert.equal(f.service.captureState()!.pauseKnown, false);
      const { phase } = (await recorder()).capture;
      if (beforeFrontier) assert.equal(phase, 'recording');
      else assert.ok(['saving', 'saved'].includes(phase), 'the boundary must seal before confirmation or manual Stop');

      f.advance(1500);
      holdReads = false;
      releaseStatus.resolve();
      await control;
      assert.equal(session.paused, true, f.activity.at(-1));
      await session.setPaused(false);
      assert.equal(session.active, true, f.activity.at(-1));
      assert.equal(session.paused, false);
      f.advance(10);
      producer.accept(rawPacket(producer, 3, 1615));
      f.advance(10);
      await recorder('capture-stop', { takeId: take.id });
      const saved = await recorder();
      assert.equal(saved.capture.phase, 'saved');
      assert.equal(saved.entries.length, 1);
      assert.equal(saved.entries[0].duration, beforeFrontier ? .025 : .005);
      assert.equal(saved.capture.saveSerial, 1);
      assert.equal(saved.capture.latestSavedPartialReason, beforeFrontier ? 'user-prefix' : 'pause-unverified');
    } finally {
      releaseStatus.resolve();
      session.dispose();
      await f.close();
      broker.close();
    }
  });
}
test('a stale applied-consumer ACK cannot confirm a newer control or a replacement session',async t=>{
  const f=await fixture(t);
  try{
    const owner=(await f.call('/bootstrap',{})).body.capability,started=await f.call('',selection,owner),sessionId=started.body.sessionId;
    const first=(await f.call('/pause',{sessionId,paused:true,commandId:'one',baseRevision:0},owner)).body;
    assert.equal((await f.call('/pause',{sessionId,paused:false,commandId:'two',baseRevision:1},owner)).status,409,'unverified control cannot be overwritten');
    assert.equal((await f.call('/pause-applied',{sessionId,paused:true,commandId:'one',revision:first.pauseRevision+1},owner)).status,409);assert.equal(f.service.captureState()!.pauseKnown,false);
    const ack={sessionId,paused:true,commandId:'one',revision:first.pauseRevision};assert.equal((await f.call('/pause-applied',ack,owner)).body.pauseKnown,true);
    const second=(await f.call('/pause',{sessionId,paused:false,commandId:'two',baseRevision:1},owner)).body;assert.equal((await f.call('/pause-applied',ack,owner)).status,409);assert.equal(f.service.captureState()!.pauseKnown,false);
    await f.call('/pause-applied',{sessionId,paused:false,commandId:'two',revision:second.pauseRevision},owner);
    assert.equal((await f.call('/pause',{sessionId,paused:true,commandId:'one',baseRevision:0},owner)).status,409,'old control cannot revive after a newer confirmed command');
    await f.call('/stop',{sessionId},owner);await f.call('',selection,owner);
    assert.equal((await f.call('/pause-applied',ack,owner)).status,403);assert.equal(f.service.captureState()!.paused,false);assert.equal(f.service.captureState()!.pauseKnown,true);
  }finally{await f.close();}
});
test('missing consumer application ACK has a bounded wall deadline even with a healthy owner',async t=>{
  const f=await fixture(t);
  try{const owner=(await f.call('/bootstrap',{})).body.capability,started=await f.call('',selection,owner);await f.call('/pause',{sessionId:started.body.sessionId,paused:true,commandId:'unconfirmed',baseRevision:0},owner);f.advance(5001);await until(()=>!f.service.busy);assert.equal(f.service.captureState()!.running,false);assert.equal(f.released,1);}
  finally{await f.close();}
});

test('an expired application ACK cannot revive a timed-out control before the sweeper runs',async t=>{
  const f=await fixture(t);
  try{const owner=(await f.call('/bootstrap',{})).body.capability,started=await f.call('',selection,owner),sessionId=started.body.sessionId;const pending=(await f.call('/pause',{sessionId,paused:true,commandId:'late-ack',baseRevision:0},owner)).body;f.advance(5001);assert.equal((await f.call('/pause-applied',{sessionId,paused:true,commandId:'late-ack',revision:pending.pauseRevision},owner)).status,409);await until(()=>!f.service.busy);assert.equal(f.service.captureState()!.running,false);}
  finally{await f.close();}
});
test('a late applied-ACK response cannot freeze a replacement consumer',async t=>{
  const f=await fixture(t);let held=false,release!:()=>void,once=true;
  const {session,view}=f.client(async(url,next)=>{const response=await next();if(once&&url.endsWith('/pause-applied')){once=false;held=true;await new Promise<void>(resolve=>release=resolve);}return response;});
  try{await session.start(selection);const old=session.setPaused(true);await until(()=>held);assert.equal(view.frozen,true);await session.stop();await session.start(selection);const id=f.service.captureState()!.sessionId;release();await old;assert.equal(session.active,true);assert.equal(view.frozen,false);assert.equal(f.service.captureState()!.sessionId,id);assert.equal(f.service.captureState()!.pauseKnown,true);}
  finally{release?.();session.dispose();await f.close();}
});
test('lost consumer ACK response retires rather than guessing that application was confirmed',async t=>{
  const f=await fixture(t);const {session}=f.client(async(url,next)=>{const response=await next();if(url.endsWith('/pause-applied'))throw new Error('Synthetic lost applied ACK');return response;});
  try{await session.start(selection);await assert.rejects(session.setPaused(true),/lost applied ACK/);assert.equal(session.active,false);assert.equal(f.service.captureState()!.running,false);assert.equal(f.released,1);}
  finally{session.dispose();await f.close();}
});
test('a viewport without an application hook cannot falsely ACK Pause',async t=>{
  const f=await fixture(t),{session,view}=f.client();
  try{await session.start(selection);delete (view as any).setFrozen;await assert.rejects(session.setPaused(true),/cannot acknowledge/);assert.equal(session.active,false);assert.equal(f.service.captureState()!.running,false);assert.equal(f.released,1);}
  finally{session.dispose();await f.close();}
});
test('authenticated status and heartbeat reconcile Pause without reviving stale reads',async t=>{
  const f=await fixture(t);let hold=false,release!:()=>void,held=false;
  const {session,view}=f.client(async(url,next)=>{const response=await next();if(hold&&url.endsWith('/status')){hold=false;held=true;await new Promise<void>(resolve=>release=resolve);}return response;});
  try{
    await session.start(selection);hold=true;const stale=session.status();await until(()=>held);
    await session.setPaused(true);release();await stale;assert.equal(view.frozen,true,'an older status cannot undo a verified Pause');
    const owner=(f.service as any).current.owner,sessionId=f.service.captureState()!.sessionId;
    await f.call('/pause',{sessionId,paused:false,commandId:'external-resume',baseRevision:1},owner);await session.status();assert.equal(session.paused,false);assert.equal(view.frozen,false);
    await f.call('/pause',{sessionId,paused:true,commandId:'external-pause',baseRevision:2},owner);await until(()=>session.paused);assert.equal(view.frozen,true,'ordinary heartbeat reconciles authenticated state too');
  }finally{session.dispose();await f.close();}
});
test('a stale heartbeat cannot undo a newer acknowledged Hands Pause',async t=>{
  const f=await fixture(t);let hold=true,held=false,release!:()=>void;
  const {session,view}=f.client(async(url,next)=>{const response=await next();if(hold&&url.endsWith('/heartbeat')){hold=false;held=true;await new Promise<void>(resolve=>release=resolve);}return response;});
  try{await session.start(selection);await until(()=>held);await session.setPaused(true);release();await delay(20);assert.equal(session.paused,true);assert.equal(view.frozen,true);assert.equal(f.service.captureState()!.paused,true);}
  finally{release?.();session.dispose();await f.close();}
});
test('unverifiable Hands control retires instead of leaving capture and viewport disagreeing',async t=>{
  const f=await fixture(t);let uncertain=false;
  const {session}=f.client(async(url,next)=>{if(uncertain&&url.endsWith('/status'))throw new Error('Synthetic lost state reply');const response=await next();if(uncertain&&url.endsWith('/pause'))throw new Error('Synthetic lost control reply');return response;});
  try{await session.start(selection);uncertain=true;await assert.rejects(session.setPaused(true),/lost control reply/);assert.equal(session.active,false);assert.equal(f.service.captureState()!.running,false);assert.equal(f.released,1);}
  finally{session.dispose();await f.close();}
});
test('a control that never reached Hands cannot be blindly retried or treated as applied',async t=>{
  const f=await fixture(t);const {session}=f.client(async(url,next)=>{if(url.endsWith('/pause'))throw new Error('Synthetic lost request');return next();});
  try{await session.start(selection);await assert.rejects(session.setPaused(true),/lost request/);assert.equal(session.active,false);assert.equal(f.service.captureState()!.running,false);assert.equal(f.released,1);}
  finally{session.dispose();await f.close();}
});
test('Hands controls serialize while a Pause response is delayed',async t=>{
  const f=await fixture(t);let first=true,held=false,release!:()=>void;
  const {session,view}=f.client(async(url,next)=>{const response=await next();if(first&&url.endsWith('/pause')){first=false;held=true;await new Promise<void>(resolve=>release=resolve);}return response;});
  try{await session.start(selection);const pause=session.setPaused(true);await until(()=>held);const resume=session.setPaused(false);await delay(20);assert.equal(f.service.captureState()!.paused,true,'Resume waits for the preceding control');release();await Promise.all([pause,resume]);assert.equal(view.frozen,false);assert.equal(session.paused,false);assert.deepEqual(f.captures.filter(s=>s.pauseKnown).slice(-2).map(s=>s.paused),[true,false]);}
  finally{session.dispose();await f.close();}
});
test('late uncertain-control reconciliation cannot freeze a replacement Hands session',async t=>{
  const f=await fixture(t);let lose=true,hold=false,held=false,release!:()=>void;
  const {session,view}=f.client(async(url,next)=>{const response=await next();if(lose&&url.endsWith('/pause')){lose=false;hold=true;throw new Error('Synthetic lost control reply');}if(hold&&url.endsWith('/status')){hold=false;held=true;await new Promise<void>(resolve=>release=resolve);}return response;});
  try{await session.start(selection);const old=session.setPaused(true);await until(()=>held);await session.stop();await session.start(selection);const id=f.service.captureState()!.sessionId;release();await old;assert.equal(session.active,true);assert.equal(session.paused,false);assert.equal(view.frozen,false);assert.equal(f.service.captureState()!.sessionId,id);assert.equal(f.released,1);}
  finally{session.dispose();await f.close();}
});

test('Hands binds a private raw bootstrap to its existing acquisition, and observer disposal never releases that lease', async t => {
  const broker = new RawHandPublicationBroker(() => performance.now(), () => ({ close() {} }));
  let producer: RawProducer | undefined;
  const create = broker.createProducer.bind(broker); broker.createProducer = info => producer = create(info);
  const f = await fixture(t, 1000000, broker);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability;
    const launched = await f.call('', selection, owner); assert.equal(launched.status, 200);
    assert.equal(f.acquired, 1); assert.equal(f.reserved, 1); assert.equal(f.released, 0);
    const raw = f.children[0].bootstrap.rawObserver; assert.equal(raw.token.length, 64); assert.notEqual(raw.token, launched.body.observer);
    assert.equal(JSON.stringify(launched.body).includes(raw.token), false); assert.equal(broker.sources().sources[0].sessionId, launched.body.sessionId);
    assert.ok(producer); producer.clock(0, 100, 100, 0);
    broker.close(); assert.equal(f.service.status(owner).phase, 'running'); assert.equal(f.released, 0, 'raw closure cannot release provider ownership');
    await f.call('/stop', { sessionId: launched.body.sessionId }, owner); assert.equal(f.released, 1); assert.equal(broker.sources().sources.length, 0);
  } finally { broker.close(); await f.close(); }
});
for (const phase of ['preparing', 'reserving', 'starting', 'running']) test(`Stop during ${phase} drains ownership once and the next explicit Start succeeds`, async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability; f.mode = phase;
    const starting = f.call('', selection, owner);
    await until(() => phase === 'preparing' ? f.acquired === 1 : phase === 'reserving' ? f.reserved === 1 : f.children.length === 1);
    const status = f.service.status(owner);
    if (phase === 'running') assert.equal((await starting).status, 200);
    const stopping = f.call('/stop', { sessionId: status.sessionId }, owner);
    await until(() => f.service.status(owner).phase === 'stopping' || !f.service.busy);
    if (phase === 'preparing') f.finishPrepare(); if (phase === 'reserving') f.finishReserve();
    await stopping; await starting;
    assert.equal(f.service.busy, false); assert.equal(f.released, 1); assert.equal(f.children.every(c => c.closed), true);
    f.mode = 'running'; const again = await f.call('', selection, owner); assert.equal(again.status, 200, again.body.error);
    await f.call('/stop', { sessionId: again.body.sessionId }, owner); assert.equal(f.released, 2); assert.equal(f.service.busy, false);
  } finally { await f.close(); }
});
test('a session reports its start, running provider and stop to the activity console', async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability;
    const started = await f.call('', selection, owner); assert.equal(started.status, 200, started.body.error);
    await f.call('/stop', { sessionId: started.body.sessionId, reason: '' }, owner);
    assert.deepEqual(f.activity, ['info: Hands session starting', 'info: Synthetic running', 'info: Hands session stopped']);
    const crashed = await f.call('', selection, owner); assert.equal(crashed.status, 200);
    f.children.at(-1).exit(); await until(() => !f.service.busy);
    assert.equal(f.activity.at(-1), 'err: Hands session failed: Provider worker exited unexpectedly', 'an unexpected worker exit is an error line');
  } finally { await f.close(); }
});
for (const phase of ['starting', 'running']) test(`worker crash during ${phase} releases and permits explicit restart`, async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability; f.mode = phase;
    const starting = f.call('', selection, owner); await until(() => f.children.length === 1);
    if (phase === 'running') await starting;
    f.children[0].exit(); await starting; await until(() => !f.service.busy);
    assert.equal(f.released, 1); assert.equal(f.service.status(owner).phase, 'failed');
    f.mode = 'running'; const again = await f.call('', selection, owner); assert.equal(again.status, 200);
    await f.call('/stop', { sessionId: again.body.sessionId }, owner); assert.equal(f.released, 2);
  } finally { await f.close(); }
});
test('startup timeout and hung Stop terminate only the owned child, verify closure, and permit restart', async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability; f.mode = 'starting';
    const starting = f.call('', selection, owner); await until(() => f.children.length === 1); f.advance(30001);
    assert.equal((await starting).status, 409); assert.equal(f.service.busy, false); assert.equal(f.released, 1);
    f.mode = 'hang-stop'; const running = await f.call('', selection, owner); assert.equal(running.status, 200);
    const stopping = f.call('/stop', { sessionId: running.body.sessionId }, owner);
    await until(() => f.service.status(owner).phase === 'stopping'); f.advance(13001); await stopping;
    assert.equal(f.children[1].killed, 1); assert.equal(f.service.busy, false); assert.equal(f.released, 2);
    f.mode = 'running'; const again = await f.call('', selection, owner); assert.equal(again.status, 200);
    await f.call('/stop', { sessionId: again.body.sessionId }, owner); assert.equal(f.released, 3);
  } finally { await f.close(); }
});
test('failure retires admission but retains ownership until exact supervisor join and launcher close', async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability;
    const run = await f.call('', selection, owner); assert.equal(run.status, 200);
    f.mode = 'join-pending'; const child = f.children[0];
    child.stdout.write('@provider ' + JSON.stringify({ phase: 'acquiring', pid: 1234567 }) + '\n');
    child.stdout.write('@provider ' + JSON.stringify({ phase: 'failed', reason: 'Tracking stalled: no usable frames' }) + '\n');
    await until(() => f.service.status(owner).phase === 'stopping');
    assert.equal(f.released, 0); assert.equal(f.service.busy, true);
    const restarting = f.call('', selection, owner); await delay(20);
    assert.equal(f.acquired, 1, 'same-page recovery cannot acquire before the old worker joins');
    child.stdout.write('@provider ' + JSON.stringify({ phase: 'joined', pid: 7654321 }) + '\n');
    assert.equal(f.released, 0, 'wrong designated process receipt cannot release');
    child.stdout.write('@provider ' + JSON.stringify({ phase: 'joined', pid: 1234567 }) + '\n'); child.exit();
    f.mode = 'running'; assert.equal((await restarting).status, 200); assert.equal(f.released, 1); assert.equal(f.acquired, 2);
  } finally { await f.close(); }
});

test('expired credentials are rejected without mutating even their old acquisition; only lifecycle teardown releases it', async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability, running = await f.call('', selection, owner); assert.equal(running.status, 200);
    f.advance(61001); const expired = await f.call('/stop', { sessionId: running.body.sessionId }, owner);
    assert.equal(expired.status, 403); assert.equal(expired.body.details.code, 'hands-page-capability-expired');
    assert.equal(f.service.busy, true); assert.equal(f.service.status().phase, 'running'); assert.equal(f.released, 0);
    f.children[0].exit(); await until(() => !f.service.busy); assert.equal(f.released, 1);
    const fresh = (await f.call('/bootstrap', {})).body.capability, restarted = await f.call('', selection, fresh); assert.equal(restarted.status, 200);
    await f.call('/stop', { sessionId: restarted.body.sessionId }, fresh); assert.equal(f.released, 2);
  } finally { await f.close(); }
});

test('idle capability expiry renews once through the real HTTP service and Start works without reload', async t => {
  const f = await fixture(t), { session } = f.client();
  try {
    await session.stop(); assert.equal(f.acquired, 0); await session.status(); assert.equal(f.bootstraps, 1);
    f.advance(61001);
    await Promise.all([session.status(), session.status()]); await session.status();
    assert.equal(f.bootstraps, 2, 'concurrent expired responses share one bootstrap'); assert.equal(f.acquired, 0);
    await session.start(selection); assert.equal(session.active, true); await session.stop();
    assert.equal(f.service.busy, false); assert.equal(f.released, 1);
    f.advance(61001); await session.start(selection); assert.equal(session.active, true, 'Start preflight also renews an idle expired page'); await session.stop(); assert.equal(f.released, 2);
  } finally { session.dispose(); await f.close(); }
});
test('late expiry reply for the old capability cannot retire a replacement session', async t => {
  const f = await fixture(t); let hold = false, release!: () => void;
  const { session } = f.client(async (url, next) => {
    const shouldHold = hold && url.endsWith('/status'); if (shouldHold) hold = false;
    const response = await next(); if (!shouldHold) return response;
    return new Promise(resolve => { release = () => resolve(response); });
  });
  try {
    await session.status(); f.advance(61001); hold = true;
    const stale = session.status(); await until(() => !!release);
    await session.status(); await session.start(selection); assert.equal(session.active, true);
    release(); await stale; assert.equal(session.active, true); assert.equal(f.released, 0); assert.equal(f.bootstraps, 2);
    await session.stop(); assert.equal(f.released, 1);
  } finally { release?.(); session.dispose(); await f.close(); }
});

test('suspended active page retires old frames before renewing and ignores old socket errors after restart', async t => {
  const f = await fixture(t, 5000), { session, view } = f.client();
  try {
    await session.start(selection); const old = f.sockets[0]; assert.equal(session.active, true);
    f.advance(61001); const resumed = await session.status();
    assert.equal(session.active, false); assert.equal(view.active, false); assert.ok(view.clears > 0); assert.equal(resumed.owns, false);
    await until(() => !f.service.busy); assert.equal(f.released, 1); assert.equal(f.bootstraps, 2);
    await session.start(selection); assert.equal(session.active, true);
    old.onerror(); old.onclose(); await delay(20); assert.equal(session.active, true, 'retired socket cannot stop the replacement session');
    await session.stop(); assert.equal(f.service.busy, false); assert.equal(f.released, 2);
  } finally { session.dispose(); await f.close(); }
});
test('tab suspension past heartbeat expiry releases before capability expiry and delayed disconnect permits restart', async t => {
  const f = await fixture(t, 5000), { session, view } = f.client();
  try {
    await session.start(selection); f.advance(5001);
    await until(() => !f.service.busy); assert.equal(f.released, 1); assert.match(f.service.status().reason, /heartbeat expired/);
    f.sockets[0].onclose(); await until(() => !session.active && !session.stopping);
    assert.equal(view.active, false); assert.equal(f.bootstraps, 1, 'still-valid page capability does not require renewal');
    await session.start(selection); assert.equal(session.active, true); await session.stop(); assert.equal(f.released, 2);
  } finally { session.dispose(); await f.close(); }
});

test('renewed page cannot adopt or stop another page which acquired during suspension', async t => {
  const f = await fixture(t), { session } = f.client();
  try {
    await session.status(); f.advance(61001);
    const other = (await f.call('/bootstrap', {})).body.capability, running = await f.call('', selection, other); assert.equal(running.status, 200);
    const status = await session.status(); assert.equal(status.owns, false); assert.equal(status.busy, true); assert.equal(session.active, false);
    await assert.rejects(session.start(selection), /owns acquisition/);
    assert.equal(f.service.status(other).sessionId, running.body.sessionId); assert.equal(f.released, 0); assert.equal(f.acquired, 1);
    await f.call('/stop', { sessionId: running.body.sessionId }, other); assert.equal(f.released, 1); assert.equal(f.service.busy, false);
  } finally { session.dispose(); await f.close(); }
});
test('same-page explicit Start drains its previous session instead of false foreign Busy', async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability;
    const first = await f.call('', selection, owner), second = await f.call('', selection, owner);
    assert.equal(second.status, 200); assert.notEqual(second.body.sessionId, first.body.sessionId);
    assert.equal(f.children[0].closed, true); assert.equal(f.released, 1); assert.equal(f.acquired, 2);
  } finally { await f.close(); }
});
test('live foreign page requires explicit takeover; stale and simultaneous targets cannot replace the winner', async t => {
  const f = await fixture(t);
  try {
    const owners = await Promise.all([1, 2, 3].map(async () => (await f.call('/bootstrap', {})).body.capability));
    const first = await f.call('', selection, owners[0]); assert.equal(first.status, 200);
    const status = (await f.call('/status', {}, owners[1])).body; assert.equal(status.takeoverAvailable, true); assert.equal(status.cleanupPending, false);
    assert.equal((await f.call('', selection, owners[1])).status, 409); assert.equal(f.released, 0);
    assert.equal((await f.call('/recover', { sessionId: first.body.sessionId }, owners[1])).status, 403);
    f.mode = 'join-pending';
    const replacements = owners.slice(1).map(owner => f.call('', { ...selection, takeoverSessionId: first.body.sessionId }, owner));
    await until(() => f.service.status().phase === 'stopping'); assert.equal(f.acquired, 1); assert.equal(f.released, 0);
    f.mode = 'running'; f.children[0].exit();
    const results = await Promise.all(replacements); assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    assert.equal(f.released, 1); assert.equal(f.acquired, 2);
    const winner = results.find(r => r.status === 200)!;
    assert.equal((await f.call('', { ...selection, takeoverSessionId: first.body.sessionId }, owners[0])).status, 409);
    assert.equal((await f.call('/stop', { sessionId: winner.body.sessionId }, owners[0])).status, 403);
    assert.equal((await f.call('/heartbeat', { sessionId: first.body.sessionId }, owners[0])).status, 403, 'late old-owner heartbeat cannot renew or retire the replacement');
    assert.equal(f.service.status().sessionId, winner.body.sessionId);
  } finally { await f.close(); }
});
test('a new page automatically drains failed same-panel leftovers without pretending another live page is Busy', async t => {
  const f = await fixture(t);
  try {
    const old = (await f.call('/bootstrap', {})).body.capability, next = (await f.call('/bootstrap', {})).body.capability;
    await f.call('', selection, old); f.mode = 'join-pending';
    f.children[0].stdout.write('@provider ' + JSON.stringify({ phase: 'failed', reason: 'Persistent malformed input' }) + '\n');
    await until(() => f.service.status().phase === 'stopping');
    const status = (await f.call('/status', {}, next)).body;
    assert.equal(status.cleanupPending, true); assert.equal(status.takeoverAvailable, false);
    const replacing = f.call('', selection, next); await delay(20); assert.equal(f.acquired, 1);
    f.mode = 'running'; f.children[0].exit(); assert.equal((await replacing).status, 200);
    assert.equal(f.released, 1); assert.equal(f.acquired, 2);
  } finally { await f.close(); }
});

test('reload continuity retires the old owning page and drains before a new explicit Start; copied tab state cannot silently adopt', async t => {
  const f = await fixture(t);
  try {
    const document = '12345678-1234-1234-1234-123456789abc';
    const first = (await f.call('/bootstrap', { document })).body;
    const running = await f.call('', selection, first.capability); assert.equal(running.status, 200);
    const copied = (await f.call('/bootstrap', { document: '22345678-1234-1234-1234-123456789abc', continuity: first.continuity, reload: false })).body;
    assert.equal(copied.owns, false); assert.equal(copied.takeoverAvailable, true); assert.equal(f.released, 0);
    const reloaded = (await f.call('/bootstrap', { document: '32345678-1234-1234-1234-123456789abc', continuity: first.continuity, reload: true })).body;
    assert.equal(reloaded.busy, false); assert.equal(f.released, 1); assert.equal(f.acquired, 1, 'reload never starts capture');
    assert.equal((await f.call('/status', {}, first.capability)).status, 403, 'retired document cannot control a replacement');
    assert.equal((await f.call('', selection, reloaded.capability)).status, 200);
  } finally { await f.close(); }
});

test('recorded target requires acknowledged support and the exact live page/session/epoch; retirement never starts acquisition', async t => {
  const broker = new RecordedInputBroker(), f = await fixture(t, 1000000, undefined, broker);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability, other = (await f.call('/bootstrap', {})).body.capability;
    const support = { version: 1, hands: 1, stateRecords: 1, paused: false };
    assert.equal((await f.call('/recorded/register', support, owner)).status, 403); assert.equal(broker.targets().targets.length, 0);
    const running = (await f.call('', selection, owner)).body, body = { ...support, sessionId: running.sessionId, epoch: running.epoch };
    assert.equal((await f.call('/recorded/register', body, other)).status, 403);
    assert.equal((await f.call('/recorded/register', { ...body, epoch: 'old' }, owner)).status, 403);
    assert.equal((await f.call('/recorded/register', { ...body, stateRecords: 0 }, owner)).status, 409);
    assert.equal(broker.targets().targets.length, 0);
    const target = await f.call('/recorded/register', body, owner); assert.equal(target.status, 200);
    assert.equal(target.body.kind, 'hands'); assert.deepEqual(target.body.supported.map((s: any) => s.kind), ['hands']);
    assert.equal((await f.call('/recorded/register', body, owner)).body.consumerEpoch, target.body.consumerEpoch, 'repeated support ACK does not replace a live consumer');
    assert.equal((await f.call('/recorded/next', body, other)).status, 403);
    assert.equal(f.acquired, 1); assert.equal(f.reserved, 1);
    await f.call('/stop', { sessionId: running.sessionId }, owner); assert.equal(broker.targets().targets.length, 0);
    assert.equal((await f.call('/recorded/next', body, owner)).status, 403); assert.equal(f.acquired, 1); assert.equal(f.released, 1);
  } finally { await f.close(); await broker.close(); }
});

for (const phase of ['preparing', 'reserving', 'starting', 'running']) test(`panel exit during ${phase} drains the old service and a new panel can acquire`, async t => {
  const f = await fixture(t);
  try {
    const owner = (await f.call('/bootstrap', {})).body.capability; f.mode = phase;
    const starting = f.call('', selection, owner);
    await until(() => phase === 'preparing' ? f.acquired === 1 : phase === 'reserving' ? f.reserved === 1 : f.children.length === 1);
    if (phase === 'running') await starting;
    const closed = f.service.close(); f.finishPrepare(); f.finishReserve(); await closed; await starting;
    assert.equal(f.service.busy, false); assert.equal(f.released, 1); assert.equal(f.children.every(c => c.closed), true);
    assert.equal((await f.call('/bootstrap', {})).status, 503, 'closed panel intentionally cannot restart');
    const replacement = await fixture(t);
    try { const token = (await replacement.call('/bootstrap', {})).body.capability, running = await replacement.call('', selection, token); assert.equal(running.status, 200); await replacement.call('/stop', { sessionId: running.body.sessionId }, token); assert.equal(replacement.released, 1); }
    finally { await replacement.close(); }
  } finally { await f.close(); }
});
