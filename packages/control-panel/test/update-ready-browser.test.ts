import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { test, type TestContext } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import type { GitRunner } from '../src/update.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { fixture } from './helpers/update-fixture.ts';

// OpenSpec (control-panel): Passive remote updates share maintenance indicators; Review what Update brings.
// Source: the owner's ask that the Update badge show only once the list it opens has been fetched, so a click opens that
// list at once and never the checking step; a newer update refreshes it in the background, and a failed early fetch is
// retried quietly.

/** A panel over two checkouts whose origin has one Core change, with origin's default-branch fetch under the test's hand. */
async function originPanel(t: TestContext) {
  const f = await fixture(t);
  const coreTip = await f.core.publish('shared.txt', 'two\n', 'feat(core): list the incoming changes (#41)');
  const before = { core: f.core.head(), workspace: f.workspace.head() };
  // The list read's fetch of origin's default branch is what a slow or failing network holds. Discovery (ls-remote) is
  // left alone: it only finds the offer.
  const origin = { fetches: 0, failing: false, held: null as Promise<void> | null, release: () => {} };
  const hold = () => { origin.held = new Promise(resolve => { origin.release = () => { origin.held = null; resolve(); }; }); };
  const runner: GitRunner = async (args, cwd, opts) => {
    if (args[0] === 'fetch' && args.some(arg => arg.startsWith('refs/heads/'))) {
      origin.fetches++;
      if (origin.failing) return { code: 128, output: 'fatal: unable to access origin: Could not resolve host' };
      // A held fetch still ends when its read is stopped, as a real one does.
      if (origin.held) await Promise.race([origin.held, new Promise(resolve => opts?.signal?.addEventListener('abort', resolve, { once: true }))]);
    }
    return f.runner(args, cwd, opts);
  };
  const server = createServer({ repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  const panel = server.panel;
  onTeardown(t, () => { origin.release(); return server.close(); });
  panel.updateDeps = { git: runner, outputsReady: async () => true };
  panel.restartActivities = () => ['Test holds the idle restart'];
  // Listening starts discovery, whose offer reads the list before it is published.
  const listen = () => new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  return { f, coreTip, before, origin, hold, server, panel, listen };
}

const update = `document.querySelector('[data-status-item="update"]')`;
const dialog = `document.querySelector('[data-ds-rebuild-dialog]')`;
const titled = (text: string) => `${dialog}?.open && ${dialog}.querySelector('[data-ds-rebuild-title]').textContent.trim() === ${JSON.stringify(text)}`;
const shown = `(() => { const d = ${dialog}, visible = element => !!element && !element.hidden && element.checkVisibility();
  return { title: d.querySelector('[data-ds-rebuild-title]').textContent.trim(), message: d.querySelector('[data-ds-rebuild-message]').textContent,
    spinning: d.querySelector('[data-ds-rebuild-status]').dataset.state === 'running',
    headings: [...d.querySelectorAll('.ds-update-changes h2')].map(h => h.textContent),
    rows: [...d.querySelectorAll('.ds-update-changes .item')].map(row => [row.querySelector('.title').textContent, row.querySelector('.value').textContent]),
    primary: [...d.querySelectorAll('.ds-dialog-actions button.primary')].filter(visible).map(button => button.textContent) }; })()`;
const CORE_LIST = { title: '1 new change', message: 'Checked origin just now.', spinning: false, headings: ['Core · 1 new'],
  rows: [['feat(core): list the incoming changes', '#41']], primary: ['Update'] };

/**
 * The page stubs the host reads every Update test stubs, counts the dialog's reads of origin (POST /api/update/incoming)
 * and records each state of the Update dialog in turn: its title while open, or "(closed)". A state is read after each
 * batch of DOM changes, and the checking step lasts at least one request, so a checking step would be recorded.
 */
const PAGE = `{
  const request = window.fetch;
  window.checks = { started: 0, ended: 0 };
  window.fetch = async (url, init) => {
    const route = new URL(url, location.href).pathname;
    if (route === '/api/host') return Response.json({exists: true, outdated: false, componentsNeedRebuild: false, appsNeedRebuild: []});
    if (route === '/api/host/setup') return Response.json({canBuild: true});
    if (route !== '/api/update/incoming' || init?.method !== 'POST') return request(url, init);
    window.checks.started++;
    try { return await request(url, init); } finally { window.checks.ended++; }
  };
  window.dialogStates = [];
  let last = '(closed)';
  new MutationObserver(() => {
    const d = document.querySelector('[data-ds-rebuild-dialog]');
    const state = d?.open ? d.querySelector('[data-ds-rebuild-title]')?.textContent.trim() || '(empty)' : '(closed)';
    if (state !== last) window.dialogStates.push(last = state);
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
}`;

async function openPage(server: { url: string }, run: (page: { evaluate: (expression: string) => Promise<any>; until: (condition: string, label: string) => Promise<void> }) => Promise<void>) {
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
    // Each look is one short evaluation: the fixture gives a browser command 10 s, so a slow wait fails with its own label.
    const until = async (condition: string, label: string) => {
      const end = Date.now() + 20000;
      while (!await evaluate(`Boolean(${condition})`)) {
        if (Date.now() >= end) assert.fail(label);
        await sleep(50);
      }
    };
    await navigate(server.url, `!!${update}`);
    await run({ evaluate, until });
  });
}

async function waitFor(condition: () => boolean, label: string) {
  const end = Date.now() + 20000;
  while (!condition()) {
    if (Date.now() >= end) assert.fail(label);
    await sleep(50);
  }
}

test('the Update badge opens its list at once while origin is slow to answer', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const s = await originPanel(t);
  await s.listen();
  await s.panel.remoteUpdates.check();
  assert.equal(s.panel.remoteUpdates.status.core?.tip, s.coreTip, 'the badge offers the Core change');
  // From here origin's fetch waits until the test lets it go: every read of origin is as slow as the test wants.
  s.hold();
  await openPage(s.server, async ({ evaluate, until }) => {
    await until(`${update}.checkVisibility()`, 'the badge shows');
    const fetches = s.origin.fetches;
    await evaluate(`${update}.click()`);
    await until(`${dialog}?.open`, 'the click opens the dialog');
    assert.deepEqual(await evaluate(shown), CORE_LIST, 'the list, under the time of the read the badge waited for');
    // Behind the list the dialog reads origin again, which is still slow; the list stays as it is.
    await waitFor(() => s.origin.fetches > fetches, 'the dialog reads origin again behind the list');
    assert.equal(await evaluate('window.checks.ended'), 0, 'that read has not answered');
    assert.deepEqual(await evaluate(shown), CORE_LIST, 'the list stays while origin is slow');
    s.origin.release();
    await until('window.checks.ended === 1', 'the quiet read answers');
    assert.deepEqual(await evaluate(shown), CORE_LIST, 'and the list it brings is the same');
    assert.deepEqual(await evaluate('window.dialogStates'), ['1 new change'], 'the checking step never showed');
    await evaluate(`${dialog}.querySelector('[data-ds-rebuild-x]').click()`);
    await until(`!${dialog}.open`, 'the corner X closes the list');
  });
  assert.equal(s.panel.jobs.list().length, 0, 'opening the list starts nothing');
  assert.deepEqual({ core: s.f.core.head(), workspace: s.f.workspace.head() }, s.before, 'and moves neither checkout');
});

test('a newer update after the badge is read in the background while the badge opens the list it has', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const s = await originPanel(t);
  await s.listen();
  await s.panel.remoteUpdates.check();
  await openPage(s.server, async ({ evaluate, until }) => {
    await until(`${update}.checkVisibility()`, 'the badge shows');
    s.hold();
    const workspaceTip = await s.f.workspace.publish('shared.txt', 'two\n', 'fix(workspace): keep the details folded (#42)');
    const fetches = s.origin.fetches;
    const found = s.panel.remoteUpdates.check(true);
    await waitFor(() => s.origin.fetches > fetches, 'the newer offer reads its list');
    // Until that list is read, the badge keeps the offer it showed and opens the list it has.
    assert.equal(s.panel.remoteUpdates.status.workspace?.available, false, 'the newer offer waits for its list');
    await evaluate(`${update}.click()`);
    await until(`${dialog}?.open`, 'the click opens the dialog');
    assert.deepEqual(await evaluate(shown), CORE_LIST, 'the last list, at once');
    s.origin.release();
    await found;
    assert.equal(s.panel.remoteUpdates.status.workspace?.tip, workspaceTip, 'the newer offer is published once its list is read');
    await until(titled('2 new changes'), 'the open list takes the newer read in place');
    assert.deepEqual(await evaluate(`(${shown}).headings`), ['Core · 1 new', 'Workspace · 1 new']);
    await evaluate(`${dialog}.querySelector('[data-ds-rebuild-x]').click()`);
    await until(`!${dialog}.open`, 'the corner X closes the list');
    await evaluate(`${update}.click()`);
    await until(`${dialog}?.open`, 'the badge opens the dialog again');
    assert.equal(await evaluate(`(${shown}).title`), '2 new changes', 'the newer list, at once');
    assert.deepEqual(await evaluate('window.dialogStates'), ['1 new change', '2 new changes', '(closed)', '2 new changes'], 'the checking step never showed');
  });
  assert.equal(s.panel.jobs.list().length, 0, 'opening the list starts nothing');
});

test('a failed early fetch keeps the badge hidden and is retried quietly until the list is read', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const s = await originPanel(t);
  s.origin.failing = true;
  s.panel.remoteUpdates.listRetryMs = 200;
  await s.listen();
  await openPage(s.server, async ({ evaluate, until }) => {
    // The first read and two retries (200 ms, then 400 ms later) fail.
    await waitFor(() => s.origin.fetches >= 3, 'the failed read is tried again by itself');
    assert.equal(s.panel.remoteUpdates.status.available, false, 'no offer without its list');
    assert.deepEqual(await evaluate(`({ badge: ${update}.checkVisibility(), toasts: document.querySelectorAll('.ds-toast').length, checks: window.checks.started })`),
      { badge: false, toasts: 0, checks: 0 }, 'no badge, no notice, and the page asked for nothing');
    s.origin.failing = false;
    await until(`${update}.checkVisibility()`, 'the badge shows once a retry reads the list');
    assert.equal(s.panel.remoteUpdates.status.core?.tip, s.coreTip);
    await evaluate(`${update}.click()`);
    await until(`${dialog}?.open`, 'the click opens the dialog');
    assert.deepEqual(await evaluate(shown), CORE_LIST, 'the list the retry read, at once');
    assert.deepEqual(await evaluate('window.dialogStates'), ['1 new change'], 'the checking step never showed');
  });
  assert.equal(s.panel.jobs.list().length, 0, 'opening the list starts nothing');
});
