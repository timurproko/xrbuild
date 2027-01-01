// Intent: the captain's "when it done it need to show label not only when selected but overall so i see what was done",
// from Headset Render variants, where step 05 showed Done only while it was selected. Every step shows its latest saved
// result whichever step is selected; the labels come from the saved results, so they stay after a reload, and deleting
// a result takes its labels away.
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

const LIST = `document.querySelector('[aria-label="Test steps"]')`;
const LABELS = `Object.fromEntries([...${LIST}.querySelectorAll('button')].map(b => [b.getAttribute('aria-label'), b.querySelector('.state')?.textContent ?? '']))`;
const FOVEATION = 'Foveation 0 at startup, then 1 and 0 while running';

test('Debug Tests shows every step\'s latest result whichever step is selected, after a reload, and not once deleted', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-tests-step-labels' }), diagnosticsDir = path.join(workspace, 'diagnostics');
  // Three results saved by the panel's own archive with each step's own result, oldest first: an All steps run that failed
  // on step 03 after 01 and 02, a Render scale 150% run the person stopped, and step 05 done.
  const archive = new TestArchive(diagnosticsDir), ids: string[] = [];
  let start = Date.now() - 3600000;
  for (const [part, outcome, current, completed, steps] of [['all', 'failed', 'aa-off', ['auto', 'aa-on'], { auto: 'recorded', 'aa-on': 'recorded', 'aa-off': 'failed' }],
    ['scale-150', 'stopped', 'scale-150', [], { 'scale-150': 'stopped' }], ['foveation-live', 'recorded', 'foveation-live', ['foveation-live'], { 'foveation-live': 'recorded' }]] as const) {
    const run: CheckRun = { id: randomUUID(), check: 'render', part, platform: 'headset', app: 'bundled:ui-kit', build: 'unavailable', start: start += 600000,
      status: 'Running', outcome, current, completed: [...completed], steps: { ...steps }, instruction: '', attempt: 1, prompt: null, files: [] };
    await archive.begin(run); await archive.finish({ ...run, status: 'Done' }, [], []);
    ids.push(run.id);
  }
  const panel = createServer({ repo: REPO, workspace, diagnosticsDir, port: await freePort() });
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:'){localStorage.setItem('panel.selected','bundled:ui-kit');sessionStorage.setItem('debug.tests.case','render');}` });
    const until = async (expected: Record<string, string>, what: string) => {
      let seen: unknown;
      for (const end = Date.now() + 10000; Date.now() < end; await sleep(50)) if (JSON.stringify(seen = await evaluate(LABELS)) === JSON.stringify(expected)) return;
      assert.deepEqual(seen, expected, what);
    };
    const saved = { 'All steps': 'Failed', Defaults: 'Done', 'Anti-aliasing On': 'Done', 'Anti-aliasing Off': 'Failed', 'Render scale 150%': 'Stopped', [FOVEATION]: 'Done',
      'Foveation 1': '', 'Foveation 0, then 1 · Anti-aliasing Off': '', 'Foveation 0, then 1 · Anti-aliasing On, layer without depth': '', 'Anti-aliasing and Render scale while running': '' };
    await navigate(`${panel.url}debug/?visit=1#test`, `!!${LIST}?.querySelector('button[aria-label="Defaults"]')`);
    for (const step of [FOVEATION, 'Render scale 150%', 'All steps']) {
      await evaluate(`${LIST}.querySelector('button[aria-label=${JSON.stringify(step)}]').click()`);
      await until(saved, `with ${step} selected, every step shows its latest result`);
    }
    await navigate(`${panel.url}debug/?visit=2#test`, `!!${LIST}?.querySelector('button[aria-label="Defaults"]')`);
    await until(saved, 'a reload shows the same labels');
    // Deleting step 05's result, the newest, takes its label away; the older results keep theirs.
    const deleted = await evaluate(`fetch('/api/debug/tests/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ run: ${JSON.stringify(ids[2])} }) }).then(r => r.status)`);
    assert.equal(deleted, 200);
    await evaluate(`window.dispatchEvent(new Event('debug-test-changed'))`);
    await until({ ...saved, [FOVEATION]: '' }, 'a deleted result takes its label away');
  });
});
