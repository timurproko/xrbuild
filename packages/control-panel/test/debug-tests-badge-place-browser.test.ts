// Intent: the captain's "lets labels on right have space so when i switch between they not jump but stay consistent with
// results placement". Switching Debug Tests between Tests and Results, the first row's badge stays where it is: the same
// right edge and the same height on the page, Results' placement, in a wide window and a narrow one.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive } from '../src/debug-test-archive.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const TAB = (name: string) => `[...document.querySelectorAll('[aria-label="Test results"] [role=tab]')].find(e => e.textContent.startsWith(${JSON.stringify(name)}))`;
const FIRST_BADGE = `(() => { const badge = document.querySelector('#test-results :is(.ds-choice-list > li:first-child, .item:first-child) .state');
  if (!badge) return null; const box = badge.getBoundingClientRect(), panel = document.querySelector('#test-results').getBoundingClientRect();
  return { word: badge.textContent, right: box.right - panel.right, top: box.top - panel.top, bottom: box.bottom - panel.top, panel: [panel.top, panel.right] }; })()`;

test('Debug Tests keeps the first row\'s badge in one place between Tests and Results, wide and narrow, and starts each label with a capital', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-tests-badge-place' }), diagnosticsDir = path.join(workspace, 'diagnostics');
  // One saved All steps run of Headset Render variants that failed on step 03 after 01 and 02.
  const archive = new TestArchive(diagnosticsDir);
  const run: CheckRun = { id: randomUUID(), check: 'render', part: 'all', platform: 'headset', app: 'bundled:ui-kit', build: 'unavailable', start: Date.now() - 600000,
    status: 'Running', outcome: 'failed', current: 'aa-off', completed: ['auto', 'aa-on'], steps: { auto: 'recorded', 'aa-on': 'recorded', 'aa-off': 'failed' },
    instruction: '', attempt: 1, prompt: null, files: [] };
  await archive.begin(run); await archive.finish({ ...run, status: 'Done' }, [], []);
  const panel = createServer({ repo: REPO, workspace, diagnosticsDir, port: await freePort() });
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:'){localStorage.setItem('panel.selected','bundled:ui-kit');sessionStorage.setItem('debug.tests.case','render');}` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${panel.url}debug/#test`, `!!document.querySelector('[aria-label="Test steps"] .state')`);
    const badge = async (tab: string) => {
      await evaluate(`${TAB(tab)}.click()`);
      let seen: { word: string; right: number; top: number; bottom: number; panel: number[] } | null = null;
      for (const end = Date.now() + 10000; Date.now() < end && !(seen = await evaluate(FIRST_BADGE) as typeof seen)?.word; await sleep(50));
      await evaluate(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`);
      return await evaluate(FIRST_BADGE) as NonNullable<typeof seen>;
    };
    for (const width of [1280, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const tests = await badge('Tests'), results = await badge('Results');
      assert.deepEqual([tests.word, results.word], ['Failed', 'Failed'], `${width} px: All steps and its result show the run's outcome`);
      assert.deepEqual(tests.panel, results.panel, `${width} px: the tab panel itself stays where it is`);
      assert.ok(Math.abs(tests.right - results.right) <= 0.5, `${width} px: the badge ends at ${tests.right} in Tests and ${results.right} in Results`);
      assert.ok(Math.abs(tests.top - results.top) <= 0.5 && Math.abs(tests.bottom - results.bottom) <= 0.5,
        `${width} px: the badge spans ${tests.top}–${tests.bottom} in Tests and ${results.top}–${results.bottom} in Results`);
    }
    // Both tabs start each label with a capital: Results' badge and Output, and every step's badge.
    const labels = await evaluate(`[...document.querySelectorAll('#test-results .item :is(.state, summary)')].map(e => e.firstChild.textContent)`) as string[];
    await evaluate(`${TAB('Tests')}.click()`);
    for (const end = Date.now() + 10000; Date.now() < end && !await evaluate(`document.querySelectorAll('[aria-label="Test steps"] .state').length === 4`); await sleep(50));
    labels.push(...await evaluate(`[...document.querySelectorAll('[aria-label="Test steps"] .state')].map(e => e.textContent)`) as string[]);
    assert.deepEqual(labels.sort(), ['Done', 'Done', 'Failed', 'Failed', 'Failed', 'Output'], `labels read ${labels.join(', ')}`);
  });
});
