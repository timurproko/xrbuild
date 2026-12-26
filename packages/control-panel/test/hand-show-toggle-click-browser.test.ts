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
  // Intent: the Hands module's Display checkboxes save on change; a Show click must persist exactly once.
  const root = await temporaryDirectory(t, { prefix: 'adjustment-ui' });
  const core = path.resolve(import.meta.dirname, '../../..'), workspace = path.join(root, 'workspace');
  const state = await saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);
  await saveHandAdjustments(core, workspace, { appearance: HAND_APPEARANCE_DEFAULTS }, state.revision);

  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  try {
    await once(app.server.listen(port, '127.0.0.1'), 'listening');
    await withBrowser(async ({ navigate, evaluate }) => {
      const checkbox = `document.querySelector('[data-field="appearance.showBones"]')`;
      const settled = `document.querySelector('#hands-adjustments-root[data-dirty="false"][data-saving="false"]')`;
      const observe = () => evaluate(`({
        checked: ${checkbox}?.checked,
        writes: performance.getEntriesByName(location.origin + '/api/hands/apply').filter(entry => entry.entryType === 'resource').length,
        settled: Boolean(${settled}),
      })`);
      await navigate(`http://127.0.0.1:${port}/hands/`, `${checkbox}?.checked && ${settled}`);
      assert.equal((await observe()).writes, 0, 'loading the saved checkbox does not write');

      await evaluate(`${checkbox}.click()`);
      const deadline = performance.now() + 10_000;
      let saved = await observe();
      while ((!saved.settled || !saved.writes) && performance.now() < deadline) {
        await sleep(25);
        saved = await observe();
      }
      assert.deepEqual(saved, { checked: false, writes: 1, settled: true }, 'Show stays off after exactly one completed save');
      assert.equal((await readHandsState(core, workspace)).profile.appearance.showBones, false, 'the workspace stores the unchecked value');
    });
  } finally { await app.close(); }
});
