import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PRESS_REVIEW_UPDATE } from './helpers/update-review.ts';
import { on } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import type { UpdateResult } from '../src/update.ts';
import type { Job } from '../src/jobs.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { fixture, git } from './helpers/update-fixture.ts';

const dialog = `document.querySelector('dialog[data-ds-update-conflict][open]')`;
const notice = `document.querySelector('.ds-toast[data-toast-id="update-held"]:not([data-leaving])')`;
const confirmUpdate = `[...${dialog}.querySelectorAll('.ds-dialog-actions button')].find(button => button.textContent === 'Update').click()`;

/** A panel whose workspace branch edits the same line the remote changes, so Update holds it for the person's choice. */
async function heldPanel(t: TestContext, { coreMoves = false } = {}) {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  const target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  if (coreMoves) await f.core.publish('other.txt', 'Remote core work\n');
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace: dir, port: await freePort() });
  server.panel.desktopSetup = { isBusy: async () => false } as never;
  server.panel.updateDeps = { git: f.runner, outputsReady: async () => true, rebuild: async () => [] };
  server.panel.restartActivities = () => ['Test holds the idle restart'];
  onTeardown(t, async () => { await server.close(); await Promise.all(server.panel.jobs.active().map(job => server.panel.jobs.wait(job))); });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await server.panel.remoteUpdates.check();
  return { f, dir, before, target, server };
}

function pageSteps(t: TestContext, server: ReturnType<typeof createServer>, evaluate: (expression: string) => Promise<unknown>) {
  const until = async (condition: string, label: string) => {
    const deadline = performance.now() + 25_000;
    do {
      if (await evaluate(`Boolean(${condition})`)) return;
      await delay(50, undefined, { signal: t.signal });
    } while (performance.now() < deadline);
    assert.fail(label);
  };
  const clickUpdate = async (click: string) => {
    // Git fetch and planning can take longer than a browser turn. Start the UI wait after this Update's job ends.
    const completions = on(server.panel.jobs, 'end', { signal: t.signal });
    try {
      await evaluate(click);
      for await (const [job] of completions as AsyncIterable<[Job]>) {
        if (job.kind !== 'update') continue;
        assert.ok(job.result, job.error ?? 'Update should report the repository results');
        const workspace = (job.result as UpdateResult).repositories.find(repo => repo.role === 'workspace');
        assert.ok(workspace, 'Update should report the workspace result');
        return { job, workspace };
      }
      assert.fail('Update job did not finish');
    } finally { await completions.return?.(); }
  };
  return { until, clickUpdate };
}

async function openPanel(server: ReturnType<typeof createServer>, { navigate, send }: {
  navigate(url: string, ready: string): Promise<unknown>; send(method: string, params?: object): Promise<unknown>;
}, page = server.url) {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
    const request = window.fetch;
    window.fetch = (url, init) => new URL(url, location.href).pathname === '/api/host/setup'
      ? Promise.resolve(Response.json({canBuild: true})) : request(url, init);
  }` });
  const button = `document.querySelector('[data-status-item="update"]')`;
  await navigate(page, `${button}?.checkVisibility() && !${button}.disabled`);
  return { button, press: `(() => { ${button}.click(); void ${PRESS_REVIEW_UPDATE}; return true; })()` };
}

// The approved Update choice must keep files untouched on Cancel and save them before applying Update. While Update runs,
// Escape must not close the window, or the person stops seeing how the update ends.
// Reported defect: the "Update needs your choice" notice stayed on screen while the confirmed Update ran. It goes once the
// person confirms, and comes back only when a new choice is needed.
test('a held Update opens the review, cancels safely, hides its choice notice and stays open on Escape while updating, and shows the saved copy after Update', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
  const { f, dir, before, target, server } = await heldPanel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { button, press } = await openPanel(server, { navigate, send });
    const { until, clickUpdate } = pageSteps(t, server, evaluate);
    const held = await clickUpdate(press);
    assert.equal(held.job.state, 'done', held.job.error);
    assert.deepEqual(held.workspace.held, ['shared.txt']);
    await until(`${dialog}?.textContent.includes('shared.txt')`, 'the completed held job opens the conflict review');
    assert.match(await evaluate(`${dialog}.querySelector('.ds-dialog-description').textContent`), /^Core is up to date\./);
    assert.equal(f.workspace.head(), before);
    await evaluate(`${dialog}.querySelector('.item button').click()`);
    await until(`${dialog}.querySelector('.ds-diff-add')`, 'the held file comparison opens');
    assert.equal(await evaluate(`${dialog}.querySelector('.ds-diff-del').textContent`), '-Local shared work');
    assert.equal(await evaluate(`${dialog}.querySelector('.ds-diff-add').textContent`), '+Remote shared work');
    await evaluate(`[...${dialog}.querySelectorAll('.ds-dialog-actions button')].find(button => button.textContent === 'Cancel').click()`);
    await until(`!${dialog}`, 'Cancel closes the review');
    assert.equal(f.workspace.head(), before);
    assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local shared work\n');
    assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
    await until(`${button}?.checkVisibility() && !${button}.disabled`, 'Update is available after Cancel');
    await evaluate(press);
    await until(`${dialog}?.textContent.includes('shared.txt')`, 'Update reopens the held review');
    await evaluate(`${dialog}.querySelector('[role=tab][data-tab=log]').click()`);
    await until(`${dialog}.querySelector('[aria-label="Update log"]')?.textContent.includes('held diagnostic')`, 'the reopened review retains the full held log');
    await evaluate(`${dialog}.querySelector('[role=tab][data-tab=files]').click()`);
    await until(notice, 'the held result asks for a choice');
    await fs.writeFile(path.join(dir, 'shared.txt'), 'New local work\n');
    const stale = await clickUpdate(confirmUpdate);
    assert.equal(stale.job.state, 'failed');
    assert.match(stale.workspace.error ?? '', /Held files changed/);
    await until(`${dialog}?.textContent.includes('The files or remote changed')`, 'changed files are replanned before taking them');
    await until(notice, 'the replanned files ask for the choice again');
    assert.equal(f.workspace.head(), before);
    assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local work\n');
    await evaluate(`${dialog}.querySelector('.item button').click()`);
    await until(`${dialog}.querySelector('.ds-diff-del')?.textContent === '-New local work'`, 'the revised choice shows the new local content');
    await evaluate(`${dialog}.querySelector('.ds-update-conflict-one button').click()`);
    const escape = async () => {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    };
    const stillBusy = () => evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve(!!document.querySelector('dialog[data-ds-update-conflict]:modal .ds-update-conflict-busy'))))`);
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    // Update asks whether outputs are current only after it moved the files, so it cannot finish while this holds it.
    server.panel.updateDeps.outputsReady = async () => { await gate; return true; };
    const applying = clickUpdate(confirmUpdate);
    try {
      await until(`${dialog}?.querySelector('.ds-update-conflict-busy')`, 'the confirmed Update shows its busy step');
      assert.equal(await evaluate(`!!${notice}`), false, 'the confirmed choice takes its notice away while Update runs');
      // Every click so far was scripted, so the page has no user activation and Chrome's close request is not cancelable.
      await escape(); await escape();
      assert.equal(await stillBusy(), true, 'Escape on a page that never had a click must not close a busy Update');
      // After a real click, Chrome lets the first Escape be cancelled but not a second one without new activation.
      const point = await evaluate(`(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))(${dialog}.querySelector('.ds-update-conflict-busy').getBoundingClientRect())`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
      await escape(); await escape();
      assert.equal(await stillBusy(), true, 'A second Escape after a click must not close a busy Update');
    } finally { release(); }
    const applied = await applying;
    assert.equal(applied.job.state, 'done', applied.job.error);
    assert.equal(applied.workspace.to, target);
    await until(`${dialog}?.textContent.includes('Updated from remote')`, 'the same window shows completion');
    assert.equal(await evaluate(`!!${notice}`), false, 'a finished Update needs no choice, so its notice stays away');
    assert.match(await evaluate(`${dialog}.querySelector('.ds-dialog-description').textContent`), /^The file now matches origin\/main\./);
    assert.equal(f.workspace.head(), target);
    assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Remote shared work\n');
    const ref = git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/');
    assert.match(ref, /^refs\/xrb-update\/backup\//);
    assert.equal(git(dir, 'show', `${ref}:shared.txt`), 'New local work');
    await evaluate(`${dialog}.querySelector('.item button').click()`);
    await until(`${dialog}.querySelector('.ds-diff-add')`, 'the saved-to-current comparison opens');
    assert.equal(await evaluate(`${dialog}.querySelector('.ds-diff-del').textContent`), '-New local work');
    assert.equal(await evaluate(`${dialog}.querySelector('.ds-diff-add').textContent`), '+Remote shared work');
    await evaluate(`${dialog}.querySelector('[role=tab][data-tab=log]').click()`);
    await until(`${dialog}.querySelector('[aria-label="Update log"]')?.textContent.includes('step')`, 'the Update log is available');
    await escape();
    await until(`!${dialog}`, 'Escape closes the finished Update again');
  });
});

// Reported defect: a held result that also needs a restart keeps its notice for the page that restart loads. Once the
// person confirmed the choice, that page must not ask for it again. The test holds the restart, so it asks the page to
// show what it carried, as the page the restart resumes does.
test('a held Update confirmed before its restart leaves no choice notice for the page after that restart', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
  const { target, server } = await heldPanel(t, { coreMoves: true });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { press } = await openPanel(server, { navigate, send });
    const { until, clickUpdate } = pageSteps(t, server, evaluate);
    const held = await clickUpdate(press);
    assert.equal(held.job.state, 'done', held.job.error);
    assert.deepEqual(held.workspace.held, ['shared.txt']);
    assert.equal((held.job.result as UpdateResult).restartRequired, true, 'the moved core needs a restart');
    await until(notice, 'the held result asks for a choice');
    await evaluate(`${notice}.querySelector('.ds-toast-action').click()`);
    await until(`${dialog}?.textContent.includes('shared.txt')`, 'Details opens the conflict review');
    const applied = await clickUpdate(confirmUpdate);
    assert.equal(applied.job.state, 'done', applied.job.error);
    assert.equal(applied.workspace.to, target);
    await until(`${dialog}?.textContent.includes('Updated from remote')`, 'the review shows completion');
    await evaluate(`${dialog}.querySelector('.ds-dialog-actions button').click()`);
    await until(`!${dialog}`, 'Close closes the finished review');
    await evaluate(`import('/features/console/update-notice.js').then(({ showCarriedUpdateNotice }) => { showCarriedUpdateNotice(document, location.origin); })`);
    assert.equal(await evaluate(`!!${notice}`), false, 'the page after the restart does not ask for the confirmed choice again');
  });
});

// Suspected defect: a tool page opens its event stream without waiting for its jobs read, and a stream that opens first
// gets every job from the panel, finished ones included. A page reloaded after the person confirmed the held choice must
// not ask for it again. The reloaded page holds its jobs read until the stream's catch-up has arrived, so the replay wins.
test('a page reloaded after a confirmed held Update does not ask for the choice again when its stream replays the jobs first', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
  const { target, server } = await heldPanel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const page = new URL('/calibration/', server.url).href;
    const { press } = await openPanel(server, { navigate, send }, page);
    const { until, clickUpdate } = pageSteps(t, server, evaluate);
    const held = await clickUpdate(press);
    assert.equal(held.job.state, 'done', held.job.error);
    assert.deepEqual(held.workspace.held, ['shared.txt']);
    await until(notice, 'the held result asks for a choice');
    await until(`${dialog}?.textContent.includes('shared.txt')`, 'the completed held job opens the conflict review');
    const applied = await clickUpdate(confirmUpdate);
    assert.equal(applied.job.state, 'done', applied.job.error);
    assert.equal(applied.workspace.to, target);
    await until(`${dialog}?.textContent.includes('Updated from remote')`, 'the review shows completion');
    // The events route writes a connecting page's catch-up before the Debug test hold (server.ts).
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch, Source = window.EventSource;
      let caughtUp; const replayed = new Promise(resolve => { caughtUp = resolve; });
      window.replayedJobs = [];
      window.EventSource = class extends Source {
        constructor(url, init) {
          super(url, init);
          const listening = new AbortController();
          this.addEventListener('job', event => { window.replayedJobs.push(JSON.parse(event.data)); }, { signal: listening.signal });
          this.addEventListener('debug-test-hold', () => { listening.abort(); caughtUp(); }, { once: true });
        }
      };
      window.fetch = (url, init) => new URL(url, location.href).pathname === '/api/jobs' ? replayed.then(() => request(url, init)) : request(url, init);
    }` });
    await navigate(page, `document.xrbConsole?.jobsRevision`);
    assert.deepEqual(await evaluate(`window.replayedJobs.filter(job => job.kind === 'update').map(job => [job.id, job.state])`),
      [[held.job.id, 'done'], [applied.job.id, 'done']], 'the stream replays both finished Updates before the jobs read answers');
    assert.equal(await evaluate(`!!${notice}`), false, 'the reloaded page does not ask for the confirmed choice again');
  });
});
