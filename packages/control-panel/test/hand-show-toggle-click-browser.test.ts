import assert from 'node:assert/strict';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { saveHandsState, readHandsState, saveHandAdjustments } from '../src/hands-state.ts';
import { HAND_APPEARANCE_DEFAULTS } from '@app/runtime/core';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('a real click on a Show box (a controlled checkbox) changes it and saves once', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'adjustment-ui' });
  const core = path.resolve(import.meta.dirname, '../../..'), workspace = path.join(root, 'workspace');
  const state = await saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);
  await saveHandAdjustments(core, workspace, { appearance: HAND_APPEARANCE_DEFAULTS }, state.revision);

  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fake metadata only' }], error: null, rejected: [] });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.captureCalls=0;window.adjustmentWrites=0;const original=fetch;window.fetch=(url,options)=>{if(url==='/api/hands/apply')adjustmentWrites++;return original(url,options)};if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{captureCalls++;throw Error('forbidden')};if(navigator.xr)navigator.xr.requestSession=()=>{captureCalls++;throw Error('forbidden')};` });
      await navigate(`http://127.0.0.1:${port}/hands/`, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);

      await evaluate(`document.querySelector('[data-field="appearance.showBones"]').click()`); await sleep(400);
      assert.deepEqual(await evaluate(`({checked:document.querySelector('[data-field="appearance.showBones"]').checked, writes: adjustmentWrites})`), { checked: false, writes: 1 }, "the click is not undone by a redraw and is one save");
    });
  } finally { app.server.close(); }
});
