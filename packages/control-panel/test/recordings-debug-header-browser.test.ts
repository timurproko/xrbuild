// Intent (XR2-968): the capture slot and the Recordings drawer are available in the Debug Tests header, in the run group
// that is already there. Source: "I want recorder is avaliable in debug test so i can take screenshots or video or hands
// during tests".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from '@xr-build/pc-checks/engine';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('the Debug Tests header carries the capture slot after Start and the Recordings drawer opens there', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-capture-header' });
  const server = createServer({ repo: REPO, workspace, recordingsRoot: `${workspace}/profile`, diagnosticsDir: `${workspace}/diagnostics`, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await navigate(`${server.url}debug/?visit=1#test`, `!!document.querySelector('#test-run-controls [aria-label="Start"], #test-run-controls [aria-label="Stop"]')`);
    const group = `document.querySelector('#test-run-controls .ds-run-control')`;
    await until(`!!${group}.querySelector('button[aria-label="Take photo"]')`);
    assert.deepEqual(await evaluate(`[...${group}.querySelectorAll('button[aria-label]:not([hidden])')].map(b => b.getAttribute('aria-label'))`), ['Start', 'Next step', 'Take photo'], 'Start, Next step, then the capture button, in the group that is already there');
    assert.equal(await evaluate(`${group}.querySelector('button[aria-label="Next step"]').disabled`), true, 'Next step keeps its place between tests, disabled');
    assert.equal(await evaluate(`${group}.querySelector('button[aria-label="Take photo"]').disabled`), true, 'it waits while no app runs');
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings-center .dropdown-btn').length === 2`);
  });
});

// A test stopping while its app draws: the header's Stopping retires the capture slot's target, and the Debug Tests control
// took it back at once, which started the slot again and looped without end, freezing the page.
test('a Debug test stopping while its app draws keeps one capture target and a responsive page', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-capture-stopping' });
  const server = createServer({ repo: REPO, workspace, recordingsRoot: `${workspace}/profile`, diagnosticsDir: `${workspace}/diagnostics`, port: await freePort() });
  const runner = server.panel.runner, idle = runner.state();
  t.mock.method(runner, 'state', () => ({ ...idle, projectId: 'bundled:ui-kit', projectName: 'UI Kit', platform: 'desktop', phase: 'running', mode: 'dev', startedMs: 1 }));
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  const active = { id: 'run-sync', check: 'sync', part: 'all', platform: 'desktop', app: 'bundled:ui-kit', build: 'test', start: Date.now(), status: 'Running', outcome: 'running',
    current: catalog().find(item => item.id === 'sync')!.parts[0].id, completed: [], instruction: 'Hold your hand still in view.', attempt: 1, prompt: null, files: [], stopping: true };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // The panel's own Debug Tests reading, with this stopping run as the active one.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const realFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const response = await realFetch(...args);
        if (typeof args[0] !== 'string' || new URL(args[0], location.href).pathname !== '/api/debug/tests' || (args[1]?.method ?? 'GET') !== 'GET') return response;
        return Response.json({ ...await response.json(), active: ${JSON.stringify(active)} });
      };` });
    const control = `document.querySelector('#test-run-controls .ds-run-control')`;
    await navigate(`${server.url}debug/?stopping=1#test`, `${control}?.querySelector('.ds-run-status')?.textContent === 'Stopping' && !!${control}.querySelector('.ds-run-extension')`);
    const generation = await evaluate(`${control}.dataset.panelRunGeneration`);
    await sleep(500);
    assert.equal(await evaluate(`${control}.dataset.panelRunGeneration`), generation, 'the control keeps one target while the test stops');
  });
});
