// Intent: Debug Tests' Results menu ends with a danger item, Delete all results, that is off while the list is empty, asks in
// the app's confirmation modal how many results of which test go, and then deletes exactly the results the tab lists (the
// selected test's) while other tests' results stay. The list and the count badge follow without a reload. The results are
// saved in a disposable folder.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { randomUUID } from 'node:crypto';
import { TestArchive } from '../src/debug-test-archive.ts';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { prepareDebugTest } from './helpers/debug-test-preparation.ts';

test('Delete all results asks first, then deletes the selected test\'s results and keeps other tests\' results', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-test-delete-all' }), diagnosticsDir = path.join(workspace, 'diagnostics');
  const server = createServer({ repo: REPO, workspace, diagnosticsDir, port: await freePort(), debugTestRunner: async () => [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  const api = (route: string, body?: object) => fetch(server.url + 'api/debug/tests' + route, body ? { method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const state = async () => await (await api('')).json() as TestState;
  const finish = async (check: string, part: string) => {
    const started = await api('/start', { check, part, platform: 'browser', app: 'bundled:ui-kit' });
    assert.equal(started.status, 202, await started.clone().text());
    const { id } = await started.json() as CheckRun;
    for (const end = Date.now() + 20000; Date.now() < end && !(await state()).history.some(run => run.id === id); await sleep(50));
    return id;
  };
  await prepareDebugTest(server.url, { check: 'launch', part: 'open', platform: 'browser', app: 'bundled:ui-kit' });
  await finish('launch', 'open'); await finish('launch', 'open');
  // Another test's saved result, written straight into the disposable folder.
  const archive = new TestArchive(diagnosticsDir), other = { id: randomUUID(), check: 'sync', part: 'all', platform: 'desktop', app: 'bundled:ui-kit', start: Date.now(), build: 'unavailable', status: 'Running', outcome: 'running', current: null, completed: [], instruction: '', attempt: 1 } as unknown as CheckRun;
  const lease = await archive.lock();
  try { await archive.begin(other); await archive.finish({ ...other, status: 'Done', outcome: 'recorded' }, [], []); } finally { await lease.release(); }
  const kept = other.id;
  const wait = async (evaluate: (value: string) => Promise<unknown>, condition: string) => { for (const end = Date.now() + 20000; Date.now() < end;) { if (await evaluate(condition)) return; await sleep(50); } assert.fail(condition); };
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(server.url + 'debug/#test', `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
    await evaluate(`[...document.querySelectorAll('[aria-label="Case catalog"] .ds-sidebar-list-item')].find(b=>b.textContent.includes('App launch')).click()`);
    await wait(evaluate, `!![...document.querySelectorAll('[role=tab]')].find(b=>b.textContent.includes('Results'))`);
    await evaluate(`[...document.querySelectorAll('[role=tab]')].find(b=>b.textContent.includes('Results')).click()`);
    await wait(evaluate, `document.querySelectorAll('#test-results [data-run]').length===2`);
    const open = () => evaluate(`document.querySelector('button[aria-label="Actions"]').click()`);
    const item = `[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent.trim()==='Delete all results')`;
    const dialog = `document.querySelector('dialog[aria-labelledby="test-delete-all-title"]')`;
    const press = (name: string) => evaluate(`[...${dialog}.querySelectorAll('button')].find(b=>b.textContent.trim()==='${name}').click()`);
    await open();
    await wait(evaluate, `!!${item}`);
    assert.equal(await evaluate(`${item}.disabled`), false);
    assert.equal(await evaluate(`${item}.parentElement.lastElementChild===${item}`), true, 'it is the last item');
    await evaluate(`${item}.click()`);
    await wait(evaluate, `!!${dialog} && ${dialog}.open`);
    assert.equal(await evaluate(`document.getElementById('test-delete-all-title').textContent`), 'Delete all results?');
    assert.match(String(await evaluate(`${dialog}.querySelector('.ds-dialog-description').textContent`)), /^2 results of .+ will be permanently deleted with their reports and logs\. This cannot be undone\.$/);
    assert.deepEqual(await evaluate(`[...${dialog}.querySelectorAll('button')].map(b=>b.textContent.trim())`), ['Cancel', 'Delete all']);
    await press('Cancel');
    await wait(evaluate, `!${dialog}`);
    assert.equal((await state()).history.filter(run => run.check === 'launch').length, 2, 'Cancel deletes nothing');
    await open(); await wait(evaluate, `!!${item}`); await evaluate(`${item}.click()`);
    await wait(evaluate, `!!${dialog}`);
    await press('Delete all');
    await wait(evaluate, `document.querySelectorAll('#test-results [data-run]').length===0`);
    await wait(evaluate, `[...document.querySelectorAll('[role=tab]')].find(b=>b.textContent.includes('Results')).textContent.includes('0')`);
    await open(); await wait(evaluate, `!!${item}`);
    assert.equal(await evaluate(`${item}.disabled`), true, 'an empty list turns it off');
  });
  assert.deepEqual((await state()).history.map(run => run.id), [kept], 'another test\'s result stays');
});
