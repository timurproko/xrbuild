import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES } from '@app/runtime/core';
import { decodeMessage } from '@app/runtime';
import { handsMessage, readHandsRecording } from '@xr-build/sdk/testing';
import { handProfile } from '@app/runtime/core';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { surfaceFor, poseAt } from '@xr-build/sdk/testing';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('opaque SDK skin has single-sided lighting from front and rear without inheriting skeleton opacity', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'mesh-material' }), core = path.resolve(import.meta.dirname, '../../..'), port = await freePort();
  const app = createServer({ repo: core, workspace, port }); app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  const surface = surfaceFor(poseAt(0, 'still', 1));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await navigate(app.url + 'hands/', `document.body?.dataset.handsView === 'ready'`);
      const properties = await evaluate(`(async()=>{
        const T=await import('three'),{HandVisual}=await import('/sdk/hand-visual.js'),{PanelFrame}=await import('/sdk/stereo.js');
        window.skinRenderer=new T.WebGLRenderer({antialias:true});skinRenderer.setSize(640,480);skinRenderer.domElement.id='skin-proof';document.body.replaceChildren(skinRenderer.domElement);
        window.skinScene=new T.Scene();skinScene.background=new T.Color('#172233');skinScene.add(new T.HemisphereLight('#ffffff','#26334a',3));const l=new T.DirectionalLight('#ffffff',3);l.position.set(-.3,.4,.6);skinScene.add(l);
        window.skinCamera=new T.PerspectiveCamera(30,640/480,.01,10);skinCamera.position.set(-.1,.08,.5);skinCamera.lookAt(-.1,.08,0);
        const v=new HandVisual();skinScene.add(v);v.applyAppearance({showJoints:false,showBones:false,opacity:0,boneColorLinear:[.2,.2,.2],meshColorLinear:[.1,.4,.7]});
        v.updateMeshes([{id:1,topology:'proof',positions:new Float32Array(${JSON.stringify(Array.from(surface.positions))}),indices:new Uint32Array(${JSON.stringify(Array.from(surface.indices))})}],new PanelFrame());
        window.skinVisual=v;skinRenderer.render(skinScene,skinCamera);const m=v.getObjectByName('app-hand-mesh').children[0].material;
        return{opaque:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite,side:m.side,color:m.color.toArray()};
      })()`);
      // Opaque skin drawn in the last (transparent-list) pass, so hands stay the top layer; the colour is the preset mesh colour.
      assert.deepEqual(properties, { opaque: 1, transparent: true, depthWrite: true, side: 0, color: [.1, .4, .7] });
      for (const side of ['front', 'rear']) {
        await evaluate(`skinCamera.position.z=${side === 'front' ? .5 : -.5};skinCamera.lookAt(-.1,.08,0);skinRenderer.render(skinScene,skinCamera)`);
        if (process.env.XRB_PROOF_DIR) { await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true }); const picture = await send('Page.captureScreenshot', { format: 'png' }); await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, `opaque-skin-${side}.png`), Buffer.from(picture.data, 'base64')); }
      }
      await evaluate(`skinVisual.disposeMeshes();skinRenderer.dispose();dispatchEvent(new Event('pagehide'))`);
    });
  } finally { await app.close(); }
});

test('Hands viewport loads the complete SDK mesh graph, samples final pose and clears/disposes retired geometry', { skip: !process.env.XRB_TEST_BROWSER || !process.env.XRB_TEST_MESH_SUPERVISOR, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'mesh-view' }), core = path.resolve(import.meta.dirname, '../../..'), port = await freePort();
  const app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  const origin = new URL(app.url).origin, run = new HandMeshRun(() => [origin], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR });
  const plugin = { owner: 'workspace:fixture', id: 'surface', label: 'Surface', available: true, reason: '', program: process.execPath,
    declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], capabilities: MESH_CAPABILITIES, settingsVersion: 1,
      settings: [{ key: 'vertices', label: 'Quality', type: 'number', min: 3, max: 9, default: 3, changeMode: 'live' }] }) };
  const descriptor = await run.start(plugin), profile = handProfile({ offsetMm: { x: 20, y: -10, z: 5 }, sizeFactor: 1.2 });
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['https://*'] });
      await navigate(app.url + 'hands/', `document.querySelector('#hands-view-error') && (!document.querySelector('#hands-view-error').hidden || document.body?.dataset.handsView === 'ready')`);
      assert.equal(await evaluate(`document.querySelector('#hands-view-error').hidden`), true);
      await evaluate(`(async()=>{window.v=(await import('/pages/hands.js')).handsPage.view;window.meshFrames=[];window.shownPoses=new Map();
        const original=fetch;window.fetch=(url,init)=>{if(String(url).endsWith('/frame'))meshFrames.push(JSON.parse(init.body));return original(url,init)};
        await v.setProfile(${JSON.stringify(profile)});v.beginSession({epoch:'mesh-fixture'});v.setMeshRuntime(${JSON.stringify(descriptor)});
        let active=true;window.stopPoseWatch=()=>{active=false;};
        function keepPose(sampleMs){if(!active)return;const hand=v.currentHands[0];if(hand)shownPoses.set(sampleMs,structuredClone(hand.keypoints));requestAnimationFrame(keepPose);}
        requestAnimationFrame(keepPose);
      })()`);
      const frame = decodeMessage(handsMessage([{ id: 1 }], 0));
      await evaluate(`window.inputFrame=${JSON.stringify(frame)};window.sourceSeq=0;window.feed=setInterval(()=>{const f=structuredClone(inputFrame),at=performance.now();f.hostTimeMs=f.captureTimeMs=at;v.pushFrame({epoch:'mesh-fixture',sequence:sourceSeq++,capturePageMs:at,frame:f});},16)`);
      for (let i = 0; i < 100 && !await evaluate(`v.meshState?.drawingGeneration !== null && v.meshState?.phase === 'Ready'`); i++) await sleep(20);
      assert.equal(await evaluate(`v.meshStatus`), 'Running');
      // Fetch may send an earlier pending fit, so compare it with the displayed sample at its own animation timestamp.
      const fitted = await evaluate(`(()=>{const f=meshFrames.find(f=>f.hands.length);return {input:f.hands[0],shown:shownPoses.get(f.sampleMs)};})()`);
      const { input, shown } = fitted;
      assert.deepEqual(input.keypoints, shown); assert.equal(input.keypoints[0][0], .02);
      assert.equal(input.observations.confidence.length, 21); assert.equal(await evaluate(`v.active`), true);
      run.configure(plugin, { vertices: 9 }, 'changed');
      for (let i = 0; i < 100 && await evaluate(`v.meshState?.appliedGeneration`) !== 2; i++) await sleep(20);
      assert.equal(await evaluate(`v.meshState.appliedGeneration`), 2);
      await evaluate(`clearInterval(feed);stopPoseWatch();v.clearHands()`); assert.equal(await evaluate(`v.currentHands.length`), 0); assert.equal(await evaluate(`v.meshState.drawingGeneration`), null);
      await evaluate(`v.clearSession()`); assert.equal(await evaluate(`v.meshState`), null); assert.equal(await evaluate(`v.setMeshRuntime(${JSON.stringify(descriptor)})`), false);
      await evaluate(`dispatchEvent(new Event('pagehide'))`);
    });
  } finally { await run.stop(); await app.close(); }
});

// Intent: a declaring processor fits the final Hands viewport skeleton with a thumb rest reference only while the thumb is solved.
test('Hands viewport relays a recorded thumb rest frame and keeps fitting after thumb hinges are disabled', { skip: !process.env.XRB_TEST_BROWSER || !process.env.XRB_TEST_MESH_SUPERVISOR, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'mesh-frames' }), core = path.resolve(import.meta.dirname, '../../..'), port = await freePort();
  const app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  const origin = new URL(app.url).origin, run = new HandMeshRun(() => [origin], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR });
  const plugin = { owner: 'workspace:fixture', id: 'surface', label: 'Surface', available: true, reason: '', program: process.execPath,
    declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], capabilities: [...MESH_CAPABILITIES, 'joint-frames-v1'], settingsVersion: 1,
      settings: [{ key: 'vertices', label: 'Quality', type: 'number', min: 3, max: 9, default: 3, changeMode: 'live' }] }) };
  const descriptor = await run.start(plugin), profile = handProfile({});
  const constraints = { version: 1, key: 'core/constraints', provider: 'core/constraints', filteringPolicy: 'post-filter', settingsVersion: 1, settings: {} };
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['https://*'] });
      await navigate(app.url + 'hands/', `document.querySelector('#hands-view-error') && (!document.querySelector('#hands-view-error').hidden || document.body?.dataset.handsView === 'ready')`);
      const clips = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url)));
      const frame = clips.find(f => f.seq === 3634);
      assert.ok(frame, 'the recorded thumb sample is available');
      await evaluate(`(async()=>{
        window.v=(await import('/pages/hands.js')).handsPage.view;
        const {decodeMeshResult}=await import('/sdk/hand-mesh-protocol.js');
        const original=fetch;
        const witnesses=new Map();
        window.waitForFit=thumb=>{
          const slot=Promise.withResolvers(); witnesses.set(thumb,slot); return slot.promise;
        };
        window.fetch=async(url,init)=>{
          const hand=String(url).endsWith('/frame') && JSON.parse(init.body).hands.find(h=>h.jointFrames);
          const key=Boolean(hand?.thumbRestFrame), slot=hand&&witnesses.get(key);
          const reply=await original(url,init);
          if(slot && reply.status===200){
            witnesses.delete(key);
            try {
              const result=decodeMeshResult(new Uint8Array(await reply.clone().arrayBuffer()));
              slot.resolve({joints:hand.jointFrames.length,rest:hand.thumbRestFrame??null,topology:result.meshes.find(m=>m.id===hand.id)?.topology});
            } catch(error) { slot.reject(error); }
          }
          return reply;
        };
        if(!await v.setProfile(${JSON.stringify(profile)},{correction:${JSON.stringify(constraints)}}))throw Error('Initial Hands profile was not applied');
        if(!v.beginSession({epoch:'mesh-frames'})||!v.setMeshRuntime(${JSON.stringify(descriptor)}))throw Error('Hands did not admit the mesh session');
        const input=${JSON.stringify(frame)};let seq=0,active=true;
        window.stopInput=()=>{active=false;};
        function feed(){if(!active)return;const f=structuredClone(input),at=performance.now();f.hostTimeMs=f.captureTimeMs=at;
          v.pushFrame({epoch:'mesh-frames',sequence:seq++,capturePageMs:at,frame:f});requestAnimationFrame(feed);}
        window.solved=waitForFit(true);
        requestAnimationFrame(feed);
      })()`);
      const observeFit = async (result: string, setting: string) => {
        try { return await evaluate(result); }
        catch (cause) { throw new Error(`No supervised mesh observation with thumb hinges ${setting}`, { cause }); }
      };
      const solved = await observeFit('solved', 'enabled');
      assert.equal(solved.joints, 21);
      assert.ok(Math.abs(Math.hypot(...solved.rest) - 1) < 1e-6);
      assert.equal(solved.topology, 'fixture-3-frames-thumb-rest');
      t.diagnostic(`Chrome Hands → managed sidecar, thumb hinges enabled: ${JSON.stringify(solved)}`);
      await evaluate(`(async()=>{
        if(!await v.setProfile(${JSON.stringify(profile)},{correction:${JSON.stringify({ ...constraints, settings: { thumbHinges: false } })}}))throw Error('Edited Hands profile was not applied');
        window.unsolved=waitForFit(false);
      })()`);
      const unsolved = await observeFit('unsolved', 'disabled');
      assert.deepEqual(unsolved, { joints: 21, rest: null, topology: 'fixture-3-frames' });
      t.diagnostic(`Chrome Hands → managed sidecar, thumb hinges disabled: ${JSON.stringify(unsolved)}`);
      await evaluate(`stopInput();dispatchEvent(new Event('pagehide'))`);
    });
  } finally { await run.stop(); await app.close(); }
});

// Intent: the Hands page sends joint frames to a processor that declares joint-frames-v1 while a layer supplies them there (here Constraints).
test('Hands viewport sends joint frames to a declaring processor while a layer supplies frames', { skip: !process.env.XRB_TEST_BROWSER || !process.env.XRB_TEST_MESH_SUPERVISOR, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'mesh-frames' }), core = path.resolve(import.meta.dirname, '../../..'), port = await freePort();
  const app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  const origin = new URL(app.url).origin, run = new HandMeshRun(() => [origin], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR });
  const plugin = { owner: 'workspace:fixture', id: 'surface', label: 'Surface', available: true, reason: '', program: process.execPath,
    declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], capabilities: [...MESH_CAPABILITIES, 'joint-frames-v1'], settingsVersion: 1,
      settings: [{ key: 'vertices', label: 'Quality', type: 'number', min: 3, max: 9, default: 3, changeMode: 'live' }] }) };
  const descriptor = await run.start(plugin), profile = handProfile({});
  const constraints = { version: 1, key: 'core/constraints', provider: 'core/constraints', filteringPolicy: 'post-filter', settingsVersion: 1, settings: {} };
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['https://*'] });
      await navigate(app.url + 'hands/', `document.querySelector('#hands-view-error') && (!document.querySelector('#hands-view-error').hidden || document.body?.dataset.handsView === 'ready')`);
      await evaluate(`(async()=>{window.v=(await import('/pages/hands.js')).handsPage.view;window.meshFrames=[];const original=fetch;window.fetch=(url,init)=>{if(String(url).endsWith('/frame'))meshFrames.push(JSON.parse(init.body));return original(url,init)};await v.setProfile(${JSON.stringify(profile)},{correction:${JSON.stringify(constraints)}});v.beginSession({epoch:'mesh-frames'});v.setMeshRuntime(${JSON.stringify(descriptor)});})()`);
      const frame = decodeMessage(handsMessage([{ id: 1, handedness: 1 }], 0));
      await evaluate(`window.inputFrame=${JSON.stringify(frame)};window.sourceSeq=0;window.feed=setInterval(()=>{const f=structuredClone(inputFrame),at=performance.now();f.hostTimeMs=f.captureTimeMs=at;v.pushFrame({epoch:'mesh-frames',sequence:sourceSeq++,capturePageMs:at,frame:f});},16)`);
      for (let i = 0; i < 150 && !await evaluate(`meshFrames.some(f=>f.hands.some(h=>h.jointFrames))`); i++) await sleep(20);
      const sent = await evaluate(`meshFrames.find(f=>f.hands.some(h=>h.jointFrames))?.hands[0].jointFrames`);
      assert.equal(sent.length, 21); assert.ok(sent.every((q: number[]) => q.length === 4 && Math.abs(Math.hypot(...q) - 1) < 1e-3));
      await evaluate(`clearInterval(feed)`);
    });
  } finally { await run.stop(); await app.close(); }
});
