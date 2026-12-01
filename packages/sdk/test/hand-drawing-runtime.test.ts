import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createXrbApp } from '../src/index.ts';
import { handProfile } from '../src/hand-profile.ts';
import { MSG_HAND_PROFILE, MSG_ACK_HAND_PROFILE, encodeProfileControl, decodeProfileControl } from '../src/hand-profile-control.ts';
import { FakeSocket, handsMessage, openHand } from './fixtures.ts';

test('reported DISPLAY case: named hand mesh hides/rechecks independently of the skeleton through the running SDK contract', () => {
  const g = globalThis as any, keys = ['innerWidth', 'innerHeight', '__XRB_HOST__', 'WebSocket', 'location'];
  const previous = Object.fromEntries(keys.map(k => [k, g[k]]));
  const runId = 'drawing-runtime-123456789', profile = handProfile();
  FakeSocket.all.length = 0;
  Object.assign(g, { innerWidth: 1280, innerHeight: 720, WebSocket: FakeSocket, location: { search: '?app-hand=native' },
    __XRB_HOST__: { version: 2, stereo: false, handProfileRunId: runId, display: { widthM: .6, heightM: .34, tiltRad: 0, pixelsW: 1280, pixelsH: 720 }, eye: { width: 1280, height: 720 }, channel: { url: 'ws://fake' }, hostNow: () => performance.now() } });
  const renderer = { domElement: { style: {}, addEventListener() {}, removeEventListener() {} }, xr: { isPresenting: false, getSession: () => null }, setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {} } as any;
  const app = createXrbApp(renderer, { autoStart: false, xrb: { pointer: false, hands: { smoothing: false, prediction: false } } });
  const socket = FakeSocket.all[0]; socket.open();
  let sequence = 0;
  const control = (skeleton: boolean, mesh: boolean, meshStyle: { color: string; brightness: number } | null = null, owner = runId) => {
    const envelope = { version: 1, runId: owner, sequence: sequence++, revision: 'd'.repeat(64), profile, drawing: { skeleton, mesh, meshStyle } };
    socket.receive(encodeProfileControl(MSG_HAND_PROFILE, envelope)); return envelope;
  };
  const surface = { id: 1, topology: 'fixture-hand-mesh', positions: new Float32Array([0, 0, 0, .01, 0, 0, 0, .01, 0]), indices: new Uint32Array([0, 1, 2]) };
  const frame = () => { socket.receive(handsMessage([{ id: 1, keypoints: openHand([0, 0, .1]) }], performance.now())); app.xrb.render(app.scene, app.camera); app.xrb.handsObject.updateMeshes([surface], app.xrb.view.panel); };
  const visible = () => ({ skeleton: app.xrb.handsObject.children[0].visible, mesh: app.xrb.handsObject.getObjectByName('app-hand-mesh')!.visible });
  try {
    control(true, true); frame(); frame();
    assert.deepEqual(visible(), { skeleton: true, mesh: true });
    const before = structuredClone(app.xrb.currentHands[0].keypoints);
    const hidden = control(true, false);
    assert.deepEqual(visible(), { skeleton: true, mesh: true }, 'application and acknowledgement occur at the frame boundary');
    frame(); assert.deepEqual(visible(), { skeleton: true, mesh: false }, 'unchecked mesh hides while the skeleton stays checked');
    frame(); assert.equal(visible().mesh, false, 'fresh geometry cannot undo the display override');
    control(true, true); frame(); assert.deepEqual(visible(), { skeleton: true, mesh: true }, 'rechecking brings the mesh back');
    control(false, true); frame(); assert.deepEqual(visible(), { skeleton: false, mesh: true }, 'skeleton visibility is independent');
    control(false, false); frame(); assert.deepEqual(visible(), { skeleton: false, mesh: false });
    control(true, true, { color: '#ff0000', brightness: .5 }); frame();
    const material = (app.xrb.handsObject.getObjectByName('app-hand-mesh')!.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    assert.equal(material.color.r, .5); assert.equal(material.color.g, 0); assert.equal(material.opacity, 1);
    assert.deepEqual(app.xrb.currentHands[0].keypoints, before, 'drawing never changes processed input');
    socket.receive(encodeProfileControl(MSG_HAND_PROFILE, hidden)); frame(); assert.equal(visible().mesh, true, 'old envelope cannot hide a newer generation');
    control(false, false, null, 'different-runtime-1234567'); frame(); assert.deepEqual(visible(), { skeleton: true, mesh: true }, 'other runs are fenced');
    const invalid = { ...hidden, sequence: sequence++, drawing: { skeleton: true, mesh: 'no', meshStyle: null } };
    socket.receive(encodeProfileControl(MSG_HAND_PROFILE, invalid)); frame(); assert.equal(visible().mesh, true, 'invalid drawing is rejected');
    assert.ok(socket.sent.some(bytes => (decodeProfileControl(bytes, MSG_ACK_HAND_PROFILE) as any)?.sequence === hidden.sequence));
  } finally {
    app.dispose();
    for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete g[k]; else g[k] = v; }
  }
});
