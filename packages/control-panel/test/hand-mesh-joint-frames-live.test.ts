import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import { fileURLToPath } from 'node:url';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES } from '@app/runtime/core';
import constraints from '@app/runtime/hand-constraints';
import { createXrbApp } from '@xr-build/sdk';
import { FakeSocket, handsMessage, openHand } from '@xr-build/sdk/testing';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Intent: while a layer supplies frames (here Constraints), a real SDK app sends joint frames through the real gateway to a processor that declared
// joint-frames-v1 (the fixture makes frames visible as three extra vertices), and to no processor that did not (the fixture exits if it is sent any).
for (const declared of [true, false]) {
  test(`a real SDK app ${declared ? 'sends' : 'does not send'} joint frames to a processor that ${declared ? 'declares' : 'does not declare'} joint-frames-v1`, { skip: !process.env.XRB_TEST_MESH_SUPERVISOR, timeout: 15000 }, async () => {
    const keys = ['innerWidth', 'innerHeight', '__XRB_HOST__', 'WebSocket', 'location', 'fetch'];
    const g = globalThis as any, previous = Object.fromEntries(keys.map(k => [k, g[k]])), fetcher = fetch;
    const run = new HandMeshRun(() => ['https://app.local'], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR });
    const p = { owner: 'workspace:fixture', id: 'surface', label: 'Fixture', available: true, reason: '', program: process.execPath,
      declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Fixture', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], settingsVersion: 1,
        capabilities: declared ? [...MESH_CAPABILITIES, 'joint-frames-v1'] : MESH_CAPABILITIES,
        settings: [{ key: 'vertices', label: 'Quality', type: 'number', min: 3, max: 9, default: 3, changeMode: 'live' }] }) };
    const descriptor = await run.start(p), renderer = { domElement: { style: {}, addEventListener() {}, removeEventListener() {} }, xr: { isPresenting: false, getSession: () => null }, setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {} } as any;
    let app: ReturnType<typeof createXrbApp> | null = null;
    try {
      Object.assign(g, { innerWidth: 1280, innerHeight: 720, WebSocket: FakeSocket, location: { search: '?app-hand=native' },
        __XRB_HOST__: { version: 2, stereo: false, handMeshRuntimeJson: JSON.stringify(descriptor), display: { widthM: .6, heightM: .34, tiltRad: 0, pixelsW: 1280, pixelsH: 720 }, eye: { width: 1280, height: 720 }, channel: { url: 'ws://fake' }, hostNow: () => performance.now() },
        fetch: (url: string, init: RequestInit) => fetcher(url, { ...init, headers: { ...init.headers, origin: 'https://app.local' } }) });
      FakeSocket.all.length = 0;
      app = createXrbApp(renderer, { autoStart: false, handVisual: true, xrb: { pointer: false, hands: { smoothing: false, prediction: false } } });
      const socket = FakeSocket.all.at(-1)!; socket.open();
      const points = openHand([0, 0, .1]);
      const render = () => { socket.receive(handsMessage([{ id: 1, handedness: 1, keypoints: points }], performance.now())); app!.xrb.render(app!.scene, app!.camera); };
      const meshCount = () => ((app!.xrb.handsObject.getObjectByName('app-hand-mesh')?.children[0] as THREE.Mesh | undefined)?.geometry.getAttribute('position').count ?? 0);
      const until = async (condition: () => boolean) => { for (let i = 0; i < 250; i++) { render(); if (condition()) return; await wait(5); } assert.fail(JSON.stringify(run.state())); };
      let largest = 0; // A fit older than the gateway's freshness window is retired for a moment under load, so only the largest mesh seen is judged.
      const settle = async () => { for (let i = 0; i < 30; i++) { render(); largest = Math.max(largest, meshCount()); await wait(5); } };
      await until(() => meshCount() === 3);
      (app.xrb as any).handIngress.configureConstraints(constraints);
      largest = 0;
      if (declared) await until(() => meshCount() === 6); else { await settle(); assert.ok(largest <= 3, `mesh grew to ${largest}`); }
      (app.xrb as any).handIngress.configureConstraints(null);
      await until(() => meshCount() === 3);
    } finally {
      app?.dispose(); await run.stop();
      for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete g[key]; else g[key] = value; }
    }
  });
}
