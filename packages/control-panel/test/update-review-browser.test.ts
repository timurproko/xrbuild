import assert from 'node:assert/strict';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { fixture, git } from './helpers/update-fixture.ts';

// Source: the XR2-1012 plan the captain approved. Update opens on a plain list of what will come (pull request number, name,
// details folded; Core then Workspace) with one primary Update; the corner X and Escape close it with no job, and Cancel
// belongs to the running update only. Update lands exactly the listed commits.
// The captain's later ask: while it checks, the dialog is the small Loading dialog (spinner, title, one line), with no empty
// body and no disabled Update, and it grows into the list without a jump; a checkout with nothing new is not listed; the
// line under the title is "Checked origin just now." with no counts; Details opens in the inset block Jobs uses, with its
// copy button, scrolling with the list.
// The owner's ask after that: the Update badge shows only with its list read and opens on it at once, so the checking step
// belongs to an Update opened with no list read, here from a maintenance link while discovery cannot reach origin.
test('Update with no list checks in the small dialog, lists only what is new and starts, pinned to the listed commits, only on Update', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180_000 }, async t => {
  const f = await fixture(t);
  // Long enough that opening Details makes the list scroll even with one change.
  const notes = ['Shows what comes before Update runs.', '', ...Array.from({ length: 40 }, (_, line) => `Line ${line + 1} of the description.`)].join('\n');
  const coreTip = await f.core.publish('shared.txt', 'two\n', `feat(core): list the incoming changes (#41)\n\n${notes}`);
  const before = { core: f.core.head(), workspace: f.workspace.head() };
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  const panel = server.panel;
  onTeardown(t, () => server.close());
  panel.updateDeps = { git: f.runner, outputsReady: async () => true };
  panel.restartActivities = () => ['Test holds the idle restart'];
  // Discovery stays offline, so no badge and no list read, until the test brings Workspace's change.
  const discover = panel.remoteUpdates.git;
  panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    // The easing is skipped under reduced motion, which hosted Windows runners report; the test asks for motion itself.
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    // The page holds the check while the test reads the checking state (from the start on a page opened by the Update
    // maintenance link, which checks as it loads), records each size easing of the Update dialog, and records what Copy writes.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch;
      window.holdCheck = () => { window.checkHeld = new Promise(resolve => { window.releaseCheck = () => { window.checkHeld = null; resolve(); }; }); };
      if (new URLSearchParams(location.search).get('maintenance') === 'update') window.holdCheck();
      window.fetch = async (url, init) => {
        const route = new URL(url, location.href).pathname;
        if (route === '/api/host') return Response.json({exists: true, outdated: false, componentsNeedRebuild: false, appsNeedRebuild: []});
        if (route === '/api/host/setup') return Response.json({canBuild: true});
        if (route === '/api/update/incoming' && init?.method === 'POST' && window.checkHeld) await window.checkHeld;
        return request(url, init);
      };
      window.dialogEasings = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches('[data-ds-rebuild-dialog]')) window.dialogEasings.push(frames.map(frame => [parseFloat(frame.width), parseFloat(frame.height)]));
        return animate.call(this, frames, options);
      };
      Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: async text => { window.copied = text; }}});
    }` });
    const update = `document.querySelector('[data-status-item="update"]')`;
    const dialog = `document.querySelector('[data-ds-rebuild-dialog]')`;
    // Each look is one short evaluation: the fixture gives a browser command 10 s, so a slow wait fails with its own label.
    const until = async (condition: string, label: string) => {
      const end = Date.now() + 20000;
      while (!await evaluate(`Boolean(${condition})`)) {
        if (Date.now() >= end) assert.fail(label);
        await sleep(50);
      }
    };
    const titled = (text: string) => `${dialog}?.open && ${dialog}.querySelector('[data-ds-rebuild-title]').textContent.trim() === ${JSON.stringify(text)}`;
    const shown = `(() => { const d = ${dialog}, visible = element => !!element && !element.hidden && element.checkVisibility();
      return { open: d.open, title: d.querySelector('[data-ds-rebuild-title]').textContent.trim(), message: d.querySelector('[data-ds-rebuild-message]').textContent,
        // A heading as seen (its name and the count badge), the badge's number, and as heard.
        headings: [...d.querySelectorAll('.ds-update-changes h2')].map(h => [(c => (c.querySelector('.ds-visually-hidden')?.remove(), c.textContent))(h.cloneNode(true)),
          h.querySelector(':scope > .ds-tab-count')?.textContent, h.textContent]),
        rows: [...d.querySelectorAll('.ds-update-changes .item')].map(row => [row.querySelector('.title').textContent, !!row.querySelector('.value')]),
        buttons: [...d.querySelectorAll('.ds-dialog-actions button')].filter(visible).map(button => button.textContent),
        primary: [...d.querySelectorAll('.ds-dialog-actions button.primary')].filter(visible).map(button => button.textContent),
        listVisible: visible(d.querySelector('.ds-update-changes')), corner: visible(d.querySelector('[data-ds-rebuild-x]')),
        width: Math.round(d.getBoundingClientRect().width) }; })()`;
    const shots = process.env.XRB_UPDATE_REVIEW_SHOTS;
    const shoot = async (name: string) => { if (shots) await writeFile(path.join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
    // The settled size: a still frame is the size the easing ends at.
    const settled = `!${dialog}.getAnimations().length`;
    const maintenance = new URL('?maintenance=update', server.url).href;

    // While it checks: the small progress dialog, its spinner, title and one line, and the corner X; no list and no buttons.
    await navigate(maintenance, titled('Checking for updates'));
    assert.equal(await evaluate(`${update}.checkVisibility()`), false, 'no badge without an offer');
    assert.deepEqual(await evaluate(shown), {
      open: true, title: 'Checking for updates', message: 'Refreshing from origin…', headings: [], rows: [], buttons: [], primary: [],
      listVisible: false, corner: true, width: 430,
    }, 'the Loading dialog look: no empty body and no disabled Update');
    assert.equal(await evaluate(`${dialog}.querySelector('[data-ds-rebuild-status]').dataset.state`), 'running', 'its spinner turns');
    await shoot('checking');
    // The corner X closes it while it checks: no job, nothing moved.
    await evaluate(`${dialog}.querySelector('[data-ds-rebuild-x]').click()`);
    await until(`!${dialog}.open`, 'the corner X closes the check');
    await evaluate('window.releaseCheck()');
    assert.equal(panel.jobs.active().length, 0);

    // The list: only Core, which has a change; Workspace has nothing new and no heading.
    await navigate(maintenance, titled('Checking for updates'));
    await evaluate('window.releaseCheck()');
    await until(`${titled('1 new change')} && ${settled}`, 'the list replaces the check');
    const review = await evaluate(shown);
    assert.deepEqual(review, {
      open: true, title: '1 new change', message: 'Checked origin just now.', headings: [['Core 1', '1', 'Core 1 new change']],
      rows: [['#41 feat(core): list the incoming changes', false]], buttons: ['Update'], primary: ['Update'], listVisible: true, corner: true, width: 660,
    }, 'only what is new, under a line with no counts, and one primary Update');
    const full = await evaluate(`Math.round(${dialog}.getBoundingClientRect().height)`);
    const [[from, to]] = (await evaluate('window.dialogEasings')).map((frames: number[][]) => frames.map(size => size.map(Math.round)));
    assert.equal(from![0], 430, 'the easing starts at the small dialog');
    assert.deepEqual(to, [660, full], 'and ends at the full one');
    assert.ok(from![1] < full, 'growing taller, not jumping');
    await shoot('review');

    // Details opens with its copy button; the description uses the list scrollport, not its own.
    await evaluate(`${dialog}.querySelector('.ds-update-changes details > summary').click()`);
    await until(`${dialog}.querySelector('.ds-update-changes details').open && ${settled}`, 'Details opens');
    const details = await evaluate(`(() => { const block = ${dialog}.querySelector('.ds-update-changes details .ds-copy-block'), pre = block.querySelector('pre');
      const list = block.closest('.ds-update-changes'), modal = block.closest('dialog');
      return { text: pre.textContent, copy: block.querySelector('button.ds-copy-action').getAttribute('aria-label'),
        detailsScroll: pre.scrollHeight - pre.clientHeight, listScrolls: list.scrollHeight > list.clientHeight,
        modalScroll: modal.scrollHeight - modal.clientHeight, inside: modal.getBoundingClientRect().bottom <= innerHeight }; })()`);
    assert.deepEqual(details, { text: notes, copy: 'Copy details', detailsScroll: 0, listScrolls: true, modalScroll: 0, inside: true });
    await shoot('details');
    await evaluate(`${dialog}.querySelector('.ds-update-changes details button.ds-copy-action').click()`);
    await until(`window.copied !== undefined && ${dialog}.querySelector('.ds-update-changes .ds-copy-pill')?.textContent === 'Copied'`, 'Copy confirms like a job log');
    assert.equal(await evaluate('window.copied'), notes, 'Copy takes the whole description');

    // The corner X closes the review: no job, nothing moved.
    await evaluate(`${dialog}.querySelector('[data-ds-rebuild-x]').click()`);
    await until(`!${dialog}.open`, 'the corner X closes the review');
    assert.equal(panel.jobs.active().length, 0);
    assert.deepEqual({ core: f.core.head(), workspace: f.workspace.head() }, before, 'closing changed nothing');

    // Once Workspace has a change too, discovery finds both and the badge offers them; both are listed, Core then Workspace;
    // Escape closes the review.
    const workspaceTip = await f.workspace.publish('shared.txt', 'two\n', 'fix(workspace): keep the details folded (#42)');
    panel.remoteUpdates.git = discover;
    await panel.remoteUpdates.check(true);
    await until(`${update}.checkVisibility()`, 'the badge offers both checkouts');
    await evaluate(`${update}.click()`);
    await until(titled('2 new changes'), 'the review lists both checkouts');
    assert.deepEqual(await evaluate(`(${shown}).headings`), [['Core 1', '1', 'Core 1 new change'], ['Workspace 1', '1', 'Workspace 1 new change']]);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(`!${dialog}.open`, 'Escape closes the review');
    assert.deepEqual({ core: f.core.head(), workspace: f.workspace.head() }, before, 'Escape changed nothing');

    // A change merged after the review waits for the next Update. The badge opens on the list it has and reads origin again
    // behind it; that read is held, so the later commit cannot reach the list before Update is pressed on it.
    await evaluate('window.holdCheck()');
    await evaluate(`${update}.click()`);
    await until(titled('2 new changes'), 'the review opens once more');
    const later = await f.core.publish('other.txt', 'two\n', 'feat(core): merged after the review (#43)');
    const ended = once(panel.jobs, 'end', { signal: t.signal });
    await evaluate(`[...${dialog}.querySelectorAll('.ds-dialog-actions button')].find(button => button.textContent === 'Update').click()`);
    const [job] = await ended;
    assert.equal(job.state, 'done', job.lines.join('\n'));
    assert.equal(f.core.head(), coreTip, 'Core stops at the reviewed commit');
    assert.equal(f.workspace.head(), workspaceTip);
    assert.notEqual(f.core.head(), later);
    assert.match(job.lines.join('\n'), /Core: origin\/main is 1 commit past the list you reviewed/);
    assert.equal(git(f.core.checkout, 'rev-parse', 'origin/main'), later, 'the later commit is fetched but not applied');
  });
});
