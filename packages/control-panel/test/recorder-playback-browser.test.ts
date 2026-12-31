import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import { PassThrough, Writable } from 'node:stream';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { readHandsState, saveHandsState, saveHandAdjustments, writeHandsState } from '../src/hands-state.ts';
import { decodeMessage, type HandsMessage } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { execCommand } from '@xr-build/test-runner/run';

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
      const [command, args, options] = execCommand('corepack', ['pnpm', 'run', 'test:write-hands']);
      execFileSync(command, args, { ...options, cwd: path.join(REPO, 'embedded', 'plugins', 'hand-recorder'), windowsHide: true, timeout: 30000,
        input: JSON.stringify({ workspace: home, id, durationMs: 20000, name: `Hands take ${index + 1}`, frames: events.map(event => event.data.sample.frame) }) });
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
  // The drawer lists the photos of the profile the panel starts with; an empty one leaves it the two takes above.
  const profile = process.env.USERPROFILE; process.env.USERPROFILE = await temporaryDirectory(t, { prefix: 'recorded-browser-profile' });
  const app = createServer({ repo: REPO, workspace: home, port: await freePort() });
  process.env.USERPROFILE = profile; // The panel read the temporary profile above; Chrome cannot start without the real one.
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
    // Hosted runners have no GPU, so Chrome draws WebGL in software. The first frame that draws a hand compiles its lit
    // shaders and prefilters their reflection map in one main-thread task, which a loaded runner stretched past both the
    // fixture's 10 s command limit and the page's 5 s session and replay deadlines. These tests assert replay state, not
    // pixels, so the view draws no hand.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('xrb.hands.display','[]');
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
    await evaluate(`(async()=>{window.page=(await import('/pages/hands.ts')).handsPage;window.recorderApi='/api/panel-extensions/bundled%3Ahand-recorder/';})()`);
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
    // Asked for (XR2-968): opening a take plays its skeleton locally and sends nothing to the running app. The panel has no
    // control that replays a take into an app (removed in review: "i dont need this"), so replay starts through the
    // Recorder's own select and play requests for the take the viewer shows.
    const tiles = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
    const post = (action: string, body: string) => `fetch(recorderApi+'${action}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${body})}).then(r=>r.status)`;
    const replay = async () => {
      const take = `(await (await fetch(recorderApi+'state')).json()).entries.find(e=>e.name===document.querySelector('dialog.shot-viewer[open] .shot-title strong').textContent)`;
      for (const action of ['select', 'play']) assert.equal(await evaluate(`(async()=>{const e=${take};return await ${post(action, '{id:e.id,revision:e.revision}')}})()`), 200, `the Recorder's ${action} request`);
    };
    await until(`document.querySelectorAll('${tiles}').length===2`);
    await evaluate(`document.querySelector('${tiles}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    await until(`fetch(recorderApi+'state').then(r=>r.json()).then(v=>v.playbackAvailable)`);
    assert.equal((await state()).busy, false, 'opening a take never feeds the running app');
    assert.equal(await evaluate('page.view.replaying'), false);
    if (order) {
      await evaluate(`document.querySelector('[data-tab="post"]').click()`); await replay();
      await until(`page.view.replaying&&page.view.currentHands.length===1&&page.view.correctionState.state==='active'`);
      assert.deepEqual(app.panel.handSessions.live?.envelope.correction?.layers.map(l => l.key), order.map(id => `core/${id}`));
      assert.deepEqual(await evaluate('page.view.profile'), preset);assert.equal(acquired, 1);assert.equal(released, 0);
      await fs.writeFile(path.join(root, `recorded-hands-${order[0]}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      await evaluate(`page.session.stop()`);assert.equal(released,1);
      return;
    }
    await evaluate(`window.__realRAF=window.requestAnimationFrame;window.__parkedRAF=[];window.requestAnimationFrame=fn=>{window.__parkedRAF.push(fn);return 0;};`); await replay();
    await until(`page.view.replaying&&page.view.currentHands.length===1`);
    const processed = await evaluate('page.view.currentHands[0].keypoints[8][0]'), raw = original!.hands[0].keypoints;
    assert.ok(Math.abs(processed - (raw[0][0] + .8 * (raw[8][0] - raw[0][0]) + .01)) < .000001, 'current geometry exactly once');
    const before = (await state()).positionMs;
    // Closing the viewer and the drawer leaves the live replay where it is.
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);
    await evaluate(`document.querySelector('.ds-console-close').click()`); await sleep(1200);
    assert.ok((await state()).positionMs > before, 'backend/common clock progresses with drawer and renderer closed');
    assert.equal(acquired, 1); assert.equal(released, 0); assert.equal(app.panel.handSessions.status().sessionId, sessionId);
    assert.equal(app.panel.recordedInputs.targets().targets[0].consumerEpoch, target.consumerEpoch);
    await evaluate(`document.querySelector('[data-console-item=plugin-bundled-hand-recorder-recordings]').click()`);
    await evaluate(`document.querySelector('${tiles}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    // Source: XR2-968 — the viewer moves In and Out independently while the take replays; both step in milliseconds.
    const slider = (name: string) => `document.querySelector('dialog.shot-viewer input[type="range"][aria-label="${name}"]')`;
    const drag = (name: string, value: number) => evaluate(`(() => { const el = ${slider(name)}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${value}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const { inMs, outMs } = await state();
    await until(`!!${slider('In')}&&!${slider('In')}.disabled`);
    for (let n = 0; n < 200 && (await state()).phase !== 'playing'; n++) await sleep(30);
    await drag('In', 500);
    for (let n = 0; n < 100 && (await state()).inMs <= inMs; n++) await sleep(30);
    assert.ok((await state()).inMs > inMs && (await state()).outMs === outMs, 'In moved alone');
    const movedIn = (await state()).inMs;
    await drag('Out', 19000);
    for (let n = 0; n < 100 && (await state()).outMs >= outMs; n++) await sleep(30);
    assert.ok((await state()).outMs < outMs && (await state()).inMs === movedIn, 'Out moved alone');
    assert.equal(await evaluate(post('stop', '{}')), 200, "the Recorder's stop request");
    for (let n = 0; n < 180 && (await state()).busy; n++) await sleep(30);
    assert.equal((await state()).busy, false); assert.equal(await evaluate('page.view.replaying'), false);
    assert.equal(await evaluate('page.session.active'), true); assert.equal(acquired, 1); assert.equal(released, 0);
    assert.deepEqual(await evaluate('page.view.profile'), preset);
    await evaluate(`window.requestAnimationFrame=window.__realRAF;for(const fn of window.__parkedRAF)requestAnimationFrame(fn);window.__parkedRAF=[]`);
    await evaluate(`page.session.stop()`); assert.equal(acquired, 1); assert.equal(released, 1); assert.equal(children[0].closed, true);
    assert.equal(app.panel.recordedInputs.targets().targets.length, 0);
  });
});
