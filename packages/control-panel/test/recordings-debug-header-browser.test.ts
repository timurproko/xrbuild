// Intent (XR2-968): the capture slot and the Recordings drawer are available in the Debug Tests header, in the run group
// that is already there. Source: "I want recorder is avaliable in debug test so i can take screenshots or video or hands
// during tests".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('the Debug Tests header carries the capture slot after Start and the Recordings drawer opens there', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-capture-header' });
  const server = createServer({ repo: REPO, workspace, diagnosticsDir: `${workspace}/diagnostics`, port: await freePort() });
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
