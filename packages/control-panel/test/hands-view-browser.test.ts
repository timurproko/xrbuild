import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { decodeMessage } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { IDLE_RATE } from '../ui/features/apps/header-rates.js';

test('core Hands opens the real SDK scene without optional tools, generated data, capture or setup', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-view' });
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const mutations: string[] = []; panel.server.on('request', req => { if (!['GET', 'HEAD'].includes(req.method!)) mutations.push(req.method + ' ' + req.url); });
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.captureCalls=0;if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{captureCalls++;throw Error('Camera forbidden')};` });
    await navigate(`${panel.url}hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('[data-field="sizeFactor"]')`);
    assert.equal(await evaluate(`document.title`), 'XR Build · Hands');
    assert.equal(await evaluate(`!!document.querySelector('canvas')`), true);
    assert.equal(await evaluate(`document.querySelector('#hands-view-error').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('#hands-tracking-fps').textContent`), IDLE_RATE);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#hands-panel [role="tab"]')].map(tab=>tab.textContent)`), ['Setup', 'Transform', 'Display', 'Layers'], 'only the side panel tabs exist (Logs live in the console)');
    assert.equal(await evaluate(`!!document.querySelector('#hands-recording-actions')`), false);
    await evaluate(`document.querySelector('#hands-view-reset').click()`); await sleep(100);
    const fullscreen = await evaluate(`(()=>{const r=document.querySelector('#hands-fullscreen').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...fullscreen });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...fullscreen });
    await sleep(100);
    const fullscreenState = await evaluate(`({active:document.fullscreenElement?.id,error:document.querySelector('#hands-view-error').textContent,errorHidden:document.querySelector('#hands-view-error').hidden})`);
    // Headless Windows may deny the native permission even for trusted input. It must be visible, not swallowed.
    if (fullscreenState.active) { assert.equal(fullscreenState.active, 'hands-workspace'); await evaluate('document.exitFullscreen()'); }
    else { assert.equal(fullscreenState.error, 'not granted'); assert.equal(fullscreenState.errorHidden, false); }
    // The page's live controls read session status over POST (bootstrap + status); that handshake owns nothing and writes nothing.
    const handshake = new Set(['POST /api/hands/session/bootstrap', 'POST /api/hands/session/status']);
    assert.equal(await evaluate(`captureCalls`), 0); assert.deepEqual(mutations.filter(m => !handshake.has(m)), []);
    assert.equal(panel.panel.handSessions.busy, false, 'opening the page never starts a Hands session');
    assert.equal(panel.panel.jobs.list().length, 0); assert.equal(panel.panel.runner.busy, false);
    await send('Emulation.setDeviceMetricsOverride', { width: 380, height: 800, deviceScaleFactor: 1, mobile: false });
    // Tab actions and overlay scrollbars re-place on the next resize observation; allow that frame, then the page must fit.
    let fits = false; for (let i = 0; i < 40 && !fits; i++) { await sleep(25); fits = await evaluate('document.documentElement.scrollWidth <= innerWidth'); }
    assert.equal(fits, true);
  });
  await assert.rejects(fs.stat(path.join(workspace, 'config/hands/profile.json')), /ENOENT/);
});

// The first frame that drew a hand compiled the lit hand shader and filtered its reflection map on the spot, freezing the
// view for 0.2 to 0.5 s. The view now compiles both in the background once a hand session starts.
test('core Hands compiles the hand shaders ahead of the first hand on a GPU and leaves a software renderer to compile on use', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-shaders' });
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const frame = decodeMessage(handsMessage([{ id: 1, at: [0, -.05, .1] }]));
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.linkedPrograms=0;for(const C of [WebGLRenderingContext,WebGL2RenderingContext]){const link=C.prototype.linkProgram;C.prototype.linkProgram=function(program){linkedPrograms++;return link.call(this,program)};}` });
    await navigate(`${panel.url}hands/`, `document.body?.dataset.handsView==='ready'`);
    const { first, compileMs, renderer } = await evaluate(`(async () => {
      const view = (await import('/pages/hands.js')).handsPage.view, frame = ${JSON.stringify(frame)}, nextFrame = () => new Promise(requestAnimationFrame);
      await nextFrame(); await nextFrame();
      const idle = view.handsCompiled;
      if (!await view.setProfile({ sizeFactor: 1, offsetMm: { x: 0, y: 0, z: 0 } })) throw Error('Hands did not apply the profile');
      if (!view.beginSession({ epoch: 'shaders', source: { owner: 'core', id: 'test' } })) throw Error('Hands did not start the session');
      const compileStart = performance.now();
      while (!view.handsCompiled) await nextFrame();
      const precompiled = await view.handsCompiled;
      const compileMs = Math.round(performance.now() - compileStart);
      await nextFrame(); await nextFrame();
      const linked = linkedPrograms;
      // A frame that samples a hand also draws it; the view may hold the first captures back to pace them.
      for (let sequence = 1; sequence <= 60 && !view.currentHands.length; sequence++) {
        const at = performance.now(), capture = { ...frame, seq: sequence, captureTimeMs: at, hostTimeMs: at };
        if (!view.pushFrame({ epoch: 'shaders', sequence, frame: capture, capturePageMs: at })) throw Error('Hands rejected capture ' + sequence);
        await nextFrame();
      }
      const gl = document.getElementById('hands-canvas').getContext('webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info');
      return { first: { idle, precompiled, hands: view.currentHands.length, linked: linkedPrograms - linked }, compileMs, renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
    })()`);
    t.diagnostic(`hand shaders compiled ${compileMs} ms after the session started, on ${renderer}`);
    // Software rendering compiles on the page's own thread, so nothing is compiled ahead there (hosted runners have no GPU).
    const software = /swiftshader|basic render driver|llvmpipe|softpipe|software/i.test(String(renderer));
    assert.deepEqual(software ? { ...first, linked: 0 } : first, { idle: null, precompiled: !software, hands: 1, linked: 0 },
      software ? 'no compile before a session and none ahead of the first hand on a software renderer' : 'no compile before a session; drawing the first hand links no shader program');
  });
});
