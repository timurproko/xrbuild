import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckItem, TestState } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

interface PartRow { label: string; end: string; endRight: number; rowRight: number; leadLeft: number; nameLeft: number }
const LAYOUT = `(() => {
  const box = el => el.getBoundingClientRect();
  const checks = Array.from(document.querySelectorAll('[aria-label="Before Play"] .state'), el => ({ label: el.textContent, right: box(el).right }));
  const rows = Array.from(document.querySelectorAll('#test-results .ds-choice-list > li > button'), button => {
    const parts = button.firstElementChild.children, end = parts[parts.length - 1];
    return { label: button.getAttribute('aria-label'), end: (end.matches('.state') ? 'badge ' : 'text ') + end.textContent, endRight: box(end).right, rowRight: box(button).right,
      leadLeft: box(parts[0]).left, nameLeft: box(parts[1]).left };
  });
  return { checks, rows };
})()`;

// The captain's asks: "align running with other labels on right", then "lets labels on right have space ... consistent
// with results placement". A part's Running badge in Debug Tests ends at one right edge with Done, the other badge a part
// shows there, and All steps' own Running while its run goes on, a row's right space inside the row as in Results. The
// part's number and name stay in their columns.
test('Debug Tests: a part\'s Running and Done badges share one right edge, a row\'s space inside it, wide and narrow', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-tests-badge-edge' });
  const panel = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  // No Quest on the cable, whatever this computer has plugged in.
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  await withBrowser(async ({ navigate, evaluate, send, on }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:') localStorage.setItem('panel.selected','bundled:ui-kit');` });
    // A test only runs a part with a headset on, so the server's own state is read and given the run it reports while
    // the packaged UI Kit check is on its second step, its first done.
    let spec: CheckItem | undefined, failure: unknown;
    const handling = new Set<Promise<void>>();
    const intercept = async ({ requestId, request }: { requestId: string; request: { method: string } }) => {
      if (request.method !== 'GET') { await send('Fetch.continueRequest', { requestId }); return; }
      const { body, base64Encoded } = await send('Fetch.getResponseBody', { requestId });
      const state = JSON.parse(base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body) as TestState;
      spec = state.catalog.find(check => check.id === 'headset-package')!;
      state.active = { check: spec.id, part: 'all', platform: 'headset', app: 'bundled:ui-kit', id: 'running-sample', build: 'unavailable', start: Date.now() - 60000,
        status: 'Running', outcome: 'running', current: spec.parts[1].id, completed: [spec.parts[0].id], steps: { [spec.parts[0].id]: 'recorded' }, prompt: null,
        instruction: 'Keep the headset on while the app keeps serving.', attempt: 1, files: [] };
      await send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify(state)).toString('base64') });
    };
    // The page keeps polling while a run is active, so a poll can be paused here when the test ends. The test stops
    // taking polls and waits for the ones it holds before the browser closes, which otherwise answers them with nothing.
    const stop = on<{ requestId: string; request: { method: string } }>('Fetch.requestPaused', paused => {
      const handled: Promise<void> = intercept(paused).catch(error => { failure ??= error; }).finally(() => handling.delete(handled));
      handling.add(handled);
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/debug/tests', requestStage: 'Response' }] });
    // One page for both widths: a navigation would cancel a poll the test is still holding.
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${panel.url}debug/#test`, `!!document.querySelector('dialog[aria-labelledby="test-run-title"][open]') && document.querySelectorAll('#test-results .ds-choice-list > li > button > .ds-flex > .state').length === 3`);
    for (let i = 0; i < 100 && !await evaluate(`document.querySelector('[aria-label="Before Play"] [data-headset-status]')?.textContent === 'Disconnected'`); i++) await sleep(50);
    for (const width of [1280, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await evaluate(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`);
      assert.equal(await evaluate('innerWidth'), width);
      const { checks, rows } = await evaluate(LAYOUT) as { checks: { label: string; right: number }[]; rows: PartRow[] };
      // A page opened during a run reads no Prerequisites: the rows above the Quest's keep their names and Refreshing.
      assert.equal(checks.at(-1)?.label, 'Disconnected', `${width} px: Prerequisites shows the headset's state`);
      const edge = checks[0].right;
      assert.deepEqual(rows.map(row => [row.label, row.end.split(' ')[0]]), [['All steps', 'badge'], [spec!.parts[0].name, 'badge'], [spec!.parts[1].name, 'badge'], [spec!.parts[2].name, 'text']], `${width} px: All steps running, the first part done, the second running`);
      // A part is a button whose 1 px frame lights on hover; the badge ends a row's right space (12 px) inside it.
      const badges = rows.filter(row => row.end.startsWith('badge'));
      assert.deepEqual(badges.map(row => row.end), ['badge Running', 'badge Done', 'badge Running']);
      for (const row of badges) assert.ok(Math.abs(row.rowRight - 12 - row.endRight) <= 0.5, `${width} px: ${row.end} ends 12 px inside its row (${row.endRight} against ${row.rowRight})`);
      assert.equal(new Set(badges.map(row => row.endRight)).size, 1, `${width} px: the badges share their right edge`);
      assert.ok(Math.abs(edge - badges[0].endRight) <= 0.5, `${width} px: Prerequisites ends where Tests and Results end (${edge} against ${badges[0].endRight})`);
      const parts = rows.slice(1);
      assert.equal(new Set(parts.map(row => row.leadLeft)).size, 1, `${width} px: the step numbers stay in one column`);
      assert.equal(new Set(parts.map(row => row.nameLeft)).size, 1, `${width} px: the step names stay in one column`);
    }
    stop();
    await Promise.all(handling);
    await send('Fetch.disable');
    if (failure) throw failure;
  });
});
