import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { readHandsState, saveHandsState, saveHandAdjustments, writeHandsState } from '../src/hands-state.ts';
import { decodeMessage, type HandsMessage } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

for (const order of [null, ['experimental-refiner', 'constraints'], ['constraints', 'experimental-refiner']]) test(order ? `captured raw Hands plays with active layers in order: ${order.join(', ')}` : 'actual plugin/Hands replay survives renderer/drawer closure, retains acquisition/current geometry and waits for post-Resume live capture', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const layered = order !== null;
  const root = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/recorded-browser'); await fs.mkdir(root, { recursive: true });
  const home = await temporaryDirectory(t, { prefix: 'recorded-browser-home' }); await fs.mkdir(path.join(home, 'recordings'));
  await fs.writeFile(path.join(home, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'] }));
  const ids = [randomUUID(), randomUUID()], offsets = [0,500,1000,1500,2000,3000,4000,5000,7000,10000,15000,19000];
  let original: HandsMessage | null = null;
  for (const [index, id] of ids.entries()) {
    const events = offsets.map((offsetMs, i) => {
      const frame = decodeMessage(handsMessage([{ id: 1 }], 1000 + offsetMs, i + 1)) as HandsMessage; original ??= frame;
      return { trackId: 'hands', trackSequence: i + 1, clipSequence: i + 1, offsetMs, sourceSequence: i + 1, clocks: { captureMs: frame.captureTimeMs, publishMs: frame.hostTimeMs, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'publication', sample: { sequence: i + 1, captureTimeMs: frame.captureTimeMs, publishTimeMs: frame.hostTimeMs, frame } } };
    });
    if (layered) {
      const { createCaptureWriter } = await import('../../../embedded/plugins/hand-recorder/capture-writer.mjs');
      const { handsCaptureAdapter } = await import('../../../embedded/plugins/hand-recorder/hands-capture.mjs');
      const track = handsCaptureAdapter().descriptor({ owner: 'core', provider: 'simulated', sourceEpoch: 'source', observationEpoch: 'track', sessionId: 'session' }, 0);
      const writer = await createCaptureWriter(home, { id, tracks: [track], maxDurationSeconds: 20 });
      const step = { trackId: track.trackId, trackSequence: 1, offsetMs: 0, sourceSequence: null, clocks: { captureMs: null, publishMs: null, arrivalMs: null }, uncertaintyMs: null, origin: 'boundary', data: { type: 'clock-segment', mapping: { segment: 1, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 } } };
      try {
        assert.ok(writer.enqueue(step, 1));
        for (const { clipSequence, ...event } of events) assert.ok(writer.enqueue({ ...event, trackId: track.trackId, trackSequence: clipSequence + 1 }, clipSequence + 1));
      } catch (error) { await writer.abandon(); throw error; }
      await writer.finish(20000, 'user', `Hands take ${index + 1}`);
      continue;
    }
    const doc = { kind: 'xrbuild-input-session', version: 3, id, createdUtc: `2026-12-11T12:00:0${index}Z`, durationMs: 20000, complete: false, stopReason: 'synthetic', integrity: { endMs: 20000, reason: 'synthetic-prefix' }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 }, tracks: [{ trackId: 'hands', kind: 'hands', schema: { id: 'provider-hands-v1', version: 1 }, source: { owner: 'fixture', id: 'hands', sourceEpoch: 'source', trackEpoch: 'track' }, capture: { stage: 'provider-publication', fidelity: 'provider-published' }, units: 'panel-metres:x-right,y-up,z-viewer', clock: { domain: 'synthetic-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] }, initialState: { known: false }, bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 }, events }] };
    await fs.writeFile(path.join(home, 'recordings', id + '.json'), JSON.stringify(doc));
    await fs.writeFile(path.join(home, 'recordings', id + '.meta.json'), JSON.stringify({ version: 1, id, name: `Synthetic ${index}`, duration: 20, in: 0, out: 20, createdUtc: doc.createdUtc }));
  }
  const initial = await readHandsState(REPO, home), selectedPreset = await saveHandsState(REPO, home, { owner: 'core', id: 'simulated' }, initial.revision);
  const nonidentity = structuredClone(selectedPreset.profile); nonidentity.sizeFactor = .8; nonidentity.offsetMm.x = 10;
  const adjusted = await saveHandAdjustments(REPO, home, nonidentity, selectedPreset.revision);
  if (order) await writeHandsState(REPO, home, adjusted.revision, () => ({ correction: { version: 2, layers: order.map(id => ({ key: { owner: 'core', id }, enabled: true, settings: null })) } }));
  const app = createServer({ repo: REPO, workspace: home, port: await freePort() });
  app.panel.nativeProviders = async () => ({ providers: [{ role: 'input' as const, name: 'simulated', builtin: true, version: '1', description: 'Synthetic fixture', path: null }], rejected: [], error: null });
  let acquired = 0, released = 0; const children: any[] = [], deps = (app.panel.handSessions as any).deps;
  deps.acquire = () => { acquired++; return () => released++; }; deps.mesh = undefined;
  if (!layered) deps.correction = async () => null;
  deps.reserve = async () => ({ ticket: 'b'.repeat(64), async handoff() {}, async close() {} });
  deps.prepare = async () => { const state = await readHandsState(REPO, home); return { workerExe: 'synthetic-fixture.exe', helperExe: 'synthetic-fixture-helper.exe', runtimeName: 'simulated', config: {}, source: { owner: 'core', id: 'simulated', label: 'Synthetic', version: '1' }, profile: state.profile, revision: state.revision, correction: state.raw.correction }; };
  deps.spawn = () => {
    const child: any = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.closed = false;
    child.exit = () => { if (!child.closed) { child.closed = true; child.stdout.end(); child.stderr.end(); child.emit('close', 0, null); } };
    child.stdin = new Writable({ write(bytes, _encoding, done) { const body = JSON.parse(bytes.toString()); if (body.token) child.stdout.write('@provider ' + JSON.stringify({ phase: 'running', url: 'ws://127.0.0.1:29999/hands' }) + '\n'); done(); } });
    child.stdin.on('finish', child.exit); child.kill = child.exit; children.push(child); return child;
  };
  await new Promise<void>(r => app.server.listen(Number(new URL(app.url).port), '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Test-only transport replaces no product driver: no process/DLL/device is launched by this fixture.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const nativeFetch=window.fetch, NativeSocket=window.WebSocket;
      window.fetch=async(...args)=>{const response=await nativeFetch(...args),route=new URL(args[0],location.href).pathname;if(route==='/api/hands/session'&&args[1]?.method==='POST'){const value=await response.clone().json();if(value.epoch)window.__syntheticEpoch=value.epoch;}if(route.endsWith('/recorded/resync')&&window.__holdResync){window.__holdResync=false;window.__resyncHeld=true;await new Promise(r=>window.__releaseResync=r);}return response;};
      class SyntheticSocket {
        readyState=0;sequence=0;credit=true;
        constructor(){setTimeout(()=>{this.readyState=1;this.onopen?.({});this.timer=setInterval(()=>this.publish(),20);},0);}
        send(data){const bytes=new Uint8Array(data);if(bytes[0]===110)this.credit=true;if(bytes[0]===111){const p0=new DataView(bytes.buffer).getFloat64(1,true),reply=new ArrayBuffer(40),v=new DataView(reply);v.setUint8(0,22);v.setUint8(1,2);v.setFloat64(8,p0+1000,true);v.setFloat64(16,p0,true);v.setFloat64(24,p0+1000,true);v.setFloat64(32,p0+1000,true);this.onmessage?.({data:reply});}}
        publish(){if(!this.credit||this.readyState!==1||window.__freezeLive)return;this.credit=false;const sequence=++this.sequence,now=performance.now()+1000,packet=new ArrayBuffer(120),v=new DataView(packet);v.setUint8(0,21);v.setUint8(1,2);v.setUint32(4,sequence,true);v.setFloat64(8,now,true);new Uint8Array(packet,16,64).set(new TextEncoder().encode(window.__syntheticEpoch));v.setBigUint64(80,BigInt(sequence),true);v.setUint8(88,2);v.setUint8(89,2);v.setUint32(92,sequence,true);v.setFloat64(96,now,true);v.setFloat64(104,now-1,true);v.setFloat32(112,50,true);this.onmessage?.({data:packet});}
        close(){clearInterval(this.timer);this.readyState=3;}
      }
      window.WebSocket=class {static OPEN=1;constructor(url,...rest){return String(url)==='ws://127.0.0.1:29999/hands'?new SyntheticSocket():new NativeSocket(url,...rest);}};
    ` });
    const until = async (expression: string) => { for (let n = 0; n < 180; n++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(`Browser condition: ${expression}`); };
    const state = async () => { const value = await (await fetch(app.url + 'api/panel-extensions/bundled%3Ahand-recorder/state')).json(); return value.playback; };
    await navigate(app.url + 'hands/', `document.body?.dataset.handsView==='ready'&&!!document.querySelector('[data-console-item=plugin-bundled-hand-recorder-recordings]')`);
    await evaluate(`(async()=>{window.page=(await import('/hands.js')).handsPage;window.recorderApi='/api/panel-extensions/bundled%3Ahand-recorder/';})()`);
    assert.equal(acquired, 0); assert.equal(app.panel.recordedInputs.targets().targets.length, 0);
    await until(`page.view.profile?.offsetMm.x===10&&page.view.profile?.sizeFactor===.8`);
    await evaluate(`page.session.start({provider:{owner:'core',id:'simulated'},revision:'fixture',registryRevision:'fixture'})`);
    await until(`page.session.active&&!!document.querySelector('#hands-pause')&&!document.querySelector('#hands-pause').disabled`);
    const target = app.panel.recordedInputs.targets().targets[0], sessionId = app.panel.handSessions.status().sessionId;
    assert.equal(acquired, 1); assert.equal(children.length, 1); assert.equal(target.kind, 'hands');
    await until(`page.view.profile.offsetMm.x===10&&page.view.profile.sizeFactor===.8`);
    const preset = await evaluate('page.view.profile');
    await evaluate(`window.__rawCount=0;page.session.subscribeRawFrames(()=>window.__rawCount++)`);
    await evaluate(`document.querySelector('[data-console-item=plugin-bundled-hand-recorder-recordings]').click()`);
    await until(`!!document.querySelector('[data-id="${ids[0]}"] .recorder-name')`);
    await evaluate(`document.querySelector('[data-id="${ids[0]}"] .recorder-name').click()`);
    await until(`!document.querySelector('.recorder-play').disabled`);
    assert.equal((await state()).busy, false, 'selection never auto-Plays');
    if (order) {
      await evaluate(`document.querySelector('[data-tab="post"]').click();document.querySelector('.recorder-play').click()`);
      await until(`page.view.replaying&&page.view.currentHands.length===1&&page.view.correctionState.state==='active'`);
      assert.deepEqual(app.panel.handSessions.live?.envelope.correction?.layers.map(l => l.key), order.map(id => `core/${id}`));
      assert.deepEqual(await evaluate('page.view.profile'), preset);assert.equal(acquired, 1);assert.equal(released, 0);
      await fs.writeFile(path.join(root, `recorded-hands-${order[0]}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await evaluate(`page.session.stop()`);assert.equal(released,1);
      return;
    }
    await evaluate(`window.__realRAF=window.requestAnimationFrame;window.__parkedRAF=[];window.requestAnimationFrame=fn=>{window.__parkedRAF.push(fn);return 0;};document.querySelector('.recorder-play').click()`);
    await until(`page.view.replaying&&page.view.currentHands.length===1`);
    const processed = await evaluate('page.view.currentHands[0].keypoints[8][0]'), raw = original!.hands[0].keypoints;
    assert.ok(Math.abs(processed - (raw[0][0] + .8 * (raw[8][0] - raw[0][0]) + .01)) < .000001, 'current geometry exactly once');
    const before = (await state()).positionMs, rawCount = await evaluate('window.__rawCount');
    await evaluate(`document.querySelector('.xrb-console-close').click()`); await sleep(1200);
    assert.ok((await state()).positionMs > before, 'backend/common clock progresses with drawer and renderer closed');
    assert.equal(await evaluate('window.__rawCount'), rawCount, 'muted health drain does not publish capture/viewport evidence');
    assert.equal(acquired, 1); assert.equal(released, 0); assert.equal(app.panel.handSessions.status().sessionId, sessionId);
    assert.equal(app.panel.recordedInputs.targets().targets[0].consumerEpoch, target.consumerEpoch);
    await evaluate(`document.querySelector('[data-console-item=plugin-bundled-hand-recorder-recordings]').click();document.querySelector('#hands-pause').click()`);
    await until('page.session.paused');
    await evaluate(`const p=document.querySelector('.recorder-position');p.value='3';p.dispatchEvent(new Event('change'))`);
    await until(`page.view.replaying&&Number(document.querySelector('.recorder-position').value)===3`);
    for (let n = 0; n < 180 && (await state()).positionMs !== 3000; n++) await sleep(30);
    assert.equal((await state()).positionMs, 3000); assert.equal((await state()).paused, true);
    await evaluate(`document.querySelector('.recorder-stop').click()`);
    for (let n = 0; n < 180 && (await state()).phase !== 'awaiting-live-resync'; n++) await sleep(30);
    assert.equal((await state()).phase, 'awaiting-live-resync'); await sleep(200); assert.equal((await state()).busy, true);
    assert.equal(await evaluate('page.view.currentHands.length'), 0); assert.equal(acquired, 1); assert.equal(released, 0);
    await evaluate(`document.querySelector('#hands-pause').click()`);
    for (let n = 0; n < 180 && (await state()).busy; n++) await sleep(30);
    assert.equal((await state()).busy, false); assert.equal(await evaluate('page.session.active'), true); assert.equal(acquired, 1); assert.equal(released, 0);
    assert.deepEqual(await evaluate('page.view.profile'), preset);
    await evaluate(`window.requestAnimationFrame=window.__realRAF;for(const fn of window.__parkedRAF)requestAnimationFrame(fn);window.__parkedRAF=[]`);
    // A held edit cannot retarget another selected clip, even while the old source is releasing.
    await until(`!document.querySelector('.recorder-play').disabled`); await evaluate(`document.querySelector('.recorder-play').click()`);
    await until('page.view.replaying');
    const handle = await evaluate(`(()=>{const r=document.querySelector('.recorder-in-marker .recorder-marker-label').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,travel:document.querySelector('.recorder-track').clientWidth/4}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: handle.x, y: handle.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handle.x + handle.travel, y: handle.y, button: 'left', buttons: 1 });
    const heldIn = await evaluate(`Number(document.querySelector('.recorder-in').value)`); assert.ok(heldIn > 1);
    await sleep(900); assert.equal(await evaluate(`Number(document.querySelector('.recorder-in').value)`), heldIn);
    await evaluate(`document.querySelector('[data-id="${ids[1]}"] .recorder-name').click()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: handle.x + handle.travel, y: handle.y, button: 'left', clickCount: 1 });
    await until(`document.querySelector('[data-id="${ids[1]}"]').dataset.selected==='true'&&!document.querySelector('.recorder-play').disabled`);
    assert.equal((await state()).selected.id, ids[1]); assert.equal((await state()).busy, false); assert.equal(await evaluate('page.view.replaying'), false, 'selection releases without auto-Play');
    for (const id of ids) assert.equal(JSON.parse(await fs.readFile(path.join(home,'recordings',id+'.meta.json'),'utf8')).in, 0, 'old held edit cannot save into either selection');
    // A delayed old Play response cannot overwrite a newer ACKed Stop.
    await evaluate(`window.__beforeHeldPlay=window.fetch;window.__holdPlay=true;window.__holdResync=true;window.fetch=async(...args)=>{const response=await window.__beforeHeldPlay(...args);const route=new URL(args[0],location.href).pathname;if(route.endsWith('hand-recorder/play')&&window.__holdPlay){window.__holdPlay=false;window.__playHeld=true;await new Promise(r=>window.__releasePlay=r);}if(route.endsWith('/recorded/resync')&&window.__holdResync){window.__holdResync=false;window.__resyncHeld=true;await new Promise(r=>window.__releaseResync=r);}return response;};document.querySelector('.recorder-play').click()`);
    await until('window.__playHeld&&page.view.replaying'); await evaluate(`document.querySelector('.recorder-stop').click()`);
    for (let n=0;n<180&&(await state()).busy;n++) await sleep(30); assert.equal((await state()).busy,false);
    await until('window.__resyncHeld'); await evaluate('window.__releasePlay()'); await until(`!document.querySelector('.recorder-play').disabled&&document.querySelector('.recorder-stop').disabled`);
    assert.equal(await evaluate('page.view.replaying'),false);
    await evaluate(`document.querySelector('.recorder-play').click()`); await sleep(100);
    assert.equal(await evaluate('page.view.replaying'),false,'new adoption waits for the old live-resync receipt');
    await evaluate('window.__releaseResync();window.fetch=window.__beforeHeldPlay'); await until('page.view.replaying');
    await evaluate(`document.querySelector('.recorder-stop').click()`); for(let n=0;n<180&&(await state()).busy;n++)await sleep(30);
    assert.equal((await state()).busy,false); assert.equal(acquired,1); assert.equal(released,0);
    await until(`!document.querySelector('.recorder-play').disabled&&document.querySelector('.recorder-stop').disabled`);
    assert.equal(await evaluate(`document.querySelector('.xrb-toast[data-toast-id=hand-recorder-error]')?.textContent??null`),null);
    for (const theme of ['light','dark']) {
      await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 800, deviceScaleFactor: 1, mobile: false });
      await evaluate(`document.documentElement.dataset.theme='${theme}'`);
      assert.equal(await evaluate(`document.querySelectorAll('.hand-recorder-transport').length`), 1);
      assert.equal(await evaluate(`document.querySelector('.hand-recorder-transport').getBoundingClientRect().right<=innerWidth`), true);
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.recorder-play,.recorder-stop')).map(b=>[b.getAttribute('title'),b.getAttribute('data-tooltip')])`), [[null,null],[null,null]]);
      await fs.writeFile(path.join(root, `recorded-input-${theme}.png`), Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
    await evaluate(`page.session.stop()`); assert.equal(acquired, 1); assert.equal(released, 1); assert.equal(children[0].closed, true);
    assert.equal(app.panel.recordedInputs.targets().targets.length, 0);
  });
});
