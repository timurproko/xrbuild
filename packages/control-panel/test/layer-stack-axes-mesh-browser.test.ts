import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES, handProfile } from '@app/runtime/core';
import { decodeMessage } from '@app/runtime';
import { handsMessage } from '@xr-build/sdk/testing';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';

// Intent (layer-stack part 3a): Joint axes is a viewer-only overlay. Switching it on beside a running hand mesh redraws the
// preview and changes neither the mesh's state nor what the mesh is sent (the same keypoints and joint frames).
test('Joint axes beside a running hand mesh redraw the preview only, not the mesh or what it receives', { skip: !process.env.XRB_TEST_BROWSER || !process.env.XRB_TEST_MESH_SUPERVISOR, timeout: 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'layers-axes-mesh' }), core = path.resolve(import.meta.dirname, '../../..'), port = await freePort();
  const app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  const origin = new URL(app.url).origin, run = new HandMeshRun(() => [origin], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR });
  const plugin = { owner: 'workspace:fixture', id: 'surface', label: 'Surface', available: true, reason: '', program: process.execPath,
    declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], capabilities: [...MESH_CAPABILITIES, 'joint-frames-v1'], settingsVersion: 1,
      settings: [{ key: 'vertices', label: 'Quality', type: 'number', min: 3, max: 9, default: 3, changeMode: 'live' }] }) };
  const descriptor = await run.start(plugin), profile = handProfile({});
  const constraints = { version: 1, key: 'core/constraints', provider: 'core/constraints', filteringPolicy: 'post-filter', settingsVersion: 1, settings: {} };
  try {
    await withBrowser(async ({ navigate, evaluate, send, on: listen }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      // https requests (the page's web fonts) are blocked by interception, not by the Network domain: Network events share
      // this connection with every reply, the running mesh makes about 130 requests a second, and on a loaded runner
      // Runtime.evaluate replies queued behind those events past their 10 s limit. Interception sends an event only for each
      // request it blocks.
      listen<{ requestId: string }>('Fetch.requestPaused', ({ requestId }) => void send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }));
      await send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
      await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView === 'ready'`);
      await evaluate(`(async()=>{window.v=(await import('/pages/hands.js')).handsPage.view;window.meshFrames=[];window.writes=[];const original=fetch;window.fetch=(url,init)=>{if(String(url).endsWith('/frame'))meshFrames.push(JSON.parse(init.body));else if(init?.method&&init.method!=='GET')writes.push(init.method+' '+url);return original(url,init)};await v.setProfile(${JSON.stringify(profile)},{correction:${JSON.stringify(constraints)}});v.beginSession({epoch:'axes-mesh'});v.setMeshRuntime(${JSON.stringify(descriptor)});})()`);
      const frame = decodeMessage(handsMessage([{ id: 1, handedness: 1 }], 0));
      await evaluate(`window.inputFrame=${JSON.stringify(frame)};window.sourceSeq=0;window.feed=setInterval(()=>{const f=structuredClone(inputFrame),at=performance.now();f.hostTimeMs=f.captureTimeMs=at;v.pushFrame({epoch:'axes-mesh',sequence:sourceSeq++,capturePageMs:at,frame:f});},16)`);
      const freshFit = `v.meshStatus === 'Running' && meshFrames.some(f => f.hands.some(h => h.jointFrames))`;
      // The first fit waits for the sidecar to configure and the hand's shaders to compile under software rendering, which
      // takes several seconds on a loaded runner, so the wait is bounded by time rather than by a count of polls.
      let fitted = false;
      for (const deadline = Date.now() + 30000; !(fitted = await evaluate(freshFit)) && Date.now() < deadline;) await sleep(25);
      assert.ok(fitted, 'a fresh fit is drawn from frames with joint frames before toggling the overlay');
      const shot = async () => { await sleep(500); return (await send('Page.captureScreenshot', { format: 'png' })).data as string; };
      // Only the hand's own area of the viewport, so the ticked checkbox in the sidebar cannot make two captures differ.
      const handArea = await evaluate(`(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x + r.width * .3, y: r.y + r.height * .2, width: r.width * .4, height: r.height * .5, scale: 1 }; })()`);
      const areaShot = async () => { await sleep(500); return (await send('Page.captureScreenshot', { format: 'png', clip: handArea })).data as string; };
      const sentFrom = (from: number) => evaluate(`meshFrames.slice(${from}).filter(f=>f.hands.length).at(-1)?.hands.map(h=>({k:h.keypoints,j:h.jointFrames})) ?? null`);
      const axesBox = `document.querySelector('#hands-constraints-root [data-joint-axes]:not(:disabled)')`;
      // Add Constraints the way a person does, so its card offers Joint axes in its Show row.
      await evaluate(`document.querySelector('[data-tab="post"]').click()`);
      for (let i = 0; i < 100 && !(await evaluate(`!!document.querySelector('#hands-layer-picker .dropdown-btn')`)); i++) await sleep(50);
      await evaluate(`document.querySelector('#hands-layer-picker .dropdown-btn').click()`);
      await sleep(300);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.getAttribute('aria-label') === 'Skeleton: Constraints').click()`);
      for (let i = 0; i < 100 && !(await evaluate(`!!(${axesBox})`)); i++) await sleep(50);
      assert.equal(await evaluate(`!!(${axesBox})`), true, 'the Constraints card offers Joint axes while Constraints runs');
      // Joint axes is offered as soon as Constraints is picked, but the pick's save first re-reads the stack and only then
      // writes it. On a loaded runner that write left after the baseline below and was counted as the click's, so the
      // baseline waits for the card to report the pick saved.
      const constraintsSaved = `(r => r.dataset.dirty === 'false' && r.dataset.saving === 'false')(document.querySelector('#hands-constraints-root'))`;
      let saved = false;
      for (const deadline = Date.now() + 30000; !(saved = await evaluate(constraintsSaved)) && Date.now() < deadline;) await sleep(25);
      assert.ok(saved, 'the Constraints pick is saved before the baseline of panel writes is read');
      const off = await shot(), offArea = await areaShot(), sentOff = await sentFrom(0), writesBefore = await evaluate(`writes.length`);
      // The frame count is read inside the click, so only frames sent after it can satisfy the fresh-frame assertion.
      const before = await evaluate(`(() => { const mark = meshFrames.length; (${axesBox}).click(); return mark; })()`) as number;
      const on = await shot(), onArea = await areaShot();
      assert.equal(await evaluate(`(${axesBox}).checked`), true, 'the checkbox is ticked');
      // Fit age can vary independently of the overlay. A held fit still draws the mesh; fallback does not.
      assert.match(await evaluate(`v.meshStatus`), /^Running(?: \(held fit\))?$/, 'the mesh keeps drawing');
      assert.notEqual(offArea, onArea, 'the preview draws the axes over the hand');
      assert.equal(await evaluate(`writes.length`), writesBefore, 'ticking Joint axes writes nothing to the panel, so a running app is not told');
      for (let i = 0; i < 100 && !(await sentFrom(before)); i++) await sleep(50);
      const sentOn = await sentFrom(before);
      for (const sent of [sentOff, sentOn]) assert.ok(sent?.length && sent.every((h: any) => h.k.length === 21 && h.j?.length === 21), 'real frames with keypoints and joint frames reached the mesh on both sides of the click');
      assert.deepEqual(sentOn, sentOff, 'the mesh receives the same keypoints and joint frames with Joint axes on');
      if (process.env.XRB_PROOF_DIR) {
        await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
        await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'axes-with-mesh-on.png'), Buffer.from(on, 'base64'));
        await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'axes-with-mesh-off.png'), Buffer.from(off, 'base64'));
      }
      await evaluate(`clearInterval(feed)`);
    });
  } finally { await run.stop(); }
});
