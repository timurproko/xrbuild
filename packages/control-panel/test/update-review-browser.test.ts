import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { fixture, git } from './helpers/update-fixture.ts';

// Source: the XR2-1012 plan the captain approved. Update opens on a plain list of what will come (pull request number, name,
// details folded; Core then Workspace) with one primary Update; the corner X and Escape close it with no job, and Cancel
// belongs to the running update only. Update lands exactly the listed commits.
test('Update lists what it brings first and starts, pinned to the listed commits, only on Update', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180_000 }, async t => {
  const f = await fixture(t);
  const coreTip = await f.core.publish('shared.txt', 'two\n', 'feat(core): list the incoming changes (#41)\n\nShows what comes before Update runs.');
  const workspaceTip = await f.workspace.publish('shared.txt', 'two\n', 'fix(workspace): keep the details folded (#42)');
  const before = { core: f.core.head(), workspace: f.workspace.head() };
  const server = createServer({ repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  const panel = server.panel;
  onTeardown(t, () => server.close());
  panel.updateDeps = { git: f.runner, outputsReady: async () => true };
  panel.restartActivities = () => ['Test holds the idle restart'];
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await panel.remoteUpdates.check();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch;
      window.fetch = async (url, init) => {
        const route = new URL(url, location.href).pathname;
        if (route === '/api/host') return Response.json({exists: true, outdated: false, componentsNeedRebuild: false, appsNeedRebuild: []});
        if (route === '/api/host/setup') return Response.json({canBuild: true});
        return request(url, init);
      };
    }` });
    const update = `document.querySelector('[data-status-item="update"]')`;
    const dialog = `document.querySelector('[data-ds-rebuild-dialog]')`;
    const until = async (condition: string, label: string) => assert.equal(await evaluate(`new Promise(resolve => {
      const end = performance.now() + 20000;
      const check = () => { if (${condition}) resolve(true); else if (performance.now() >= end) resolve(false); else requestAnimationFrame(check); };
      check();
    })`), true, label);
    const shown = `(() => { const d = ${dialog}, visible = element => !!element && !element.hidden && element.checkVisibility();
      return { open: d.open, title: d.querySelector('[data-ds-rebuild-title]').textContent.trim(), message: d.querySelector('[data-ds-rebuild-message]').textContent,
        headings: [...d.querySelectorAll('.ds-update-changes h2')].map(h => h.textContent),
        rows: [...d.querySelectorAll('.ds-update-changes .item')].map(row => [row.querySelector('.title').textContent, row.querySelector('.value').textContent]),
        details: [...d.querySelectorAll('.ds-update-changes details')].map(item => [item.open, item.querySelector('p').textContent]),
        buttons: [...d.querySelectorAll('.ds-dialog-actions button')].filter(visible).map(button => button.textContent),
        primary: [...d.querySelectorAll('.ds-dialog-actions button.primary')].filter(visible).map(button => button.textContent),
        listVisible: visible(d.querySelector('.ds-update-changes')), logFrame: visible(d.querySelector('.ds-copy-block')) }; })()`;
    await navigate(server.url, `${update}?.checkVisibility()`);

    await evaluate(`${update}.click()`);
    await until(`${dialog}?.open && ${dialog}.querySelector('[data-ds-rebuild-title]').textContent.trim() === '2 new changes'`, 'the review lists both checkouts');
    const review = await evaluate(shown);
    assert.deepEqual(review, {
      open: true, title: '2 new changes', message: 'Core 1, Workspace 1. Checked origin just now.',
      headings: ['Core · 1 new', 'Workspace · 1 new'],
      rows: [['feat(core): list the incoming changes', '#41'], ['fix(workspace): keep the details folded', '#42']],
      details: [[false, 'Shows what comes before Update runs.']],
      buttons: ['Update'], primary: ['Update'], listVisible: true, logFrame: false,
    }, 'a plain list with folded details and one primary Update: no Cancel, no Copy, no log frame');
    assert.equal(await evaluate(`document.querySelectorAll('[data-ds-rebuild-dialog] .ds-update-changes .ds-copy-block, [data-ds-rebuild-dialog] .ds-update-changes .log').length`), 0);
    const shot = process.env.XRB_UPDATE_REVIEW_SHOT;
    if (shot) await (await import('node:fs/promises')).writeFile(shot, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

    // The corner X closes the review: no job, nothing moved.
    await evaluate(`${dialog}.querySelector('[data-ds-rebuild-x]').click()`);
    await until(`!${dialog}.open`, 'the corner X closes the review');
    assert.equal(panel.jobs.active().length, 0);
    assert.deepEqual({ core: f.core.head(), workspace: f.workspace.head() }, before, 'closing changed nothing');

    // Escape does the same.
    await evaluate(`${update}.click()`);
    await until(`${dialog}.open && ${dialog}.querySelector('[data-ds-rebuild-title]').textContent.trim() === '2 new changes'`, 'the review opens again');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(`!${dialog}.open`, 'Escape closes the review');
    assert.deepEqual({ core: f.core.head(), workspace: f.workspace.head() }, before, 'Escape changed nothing');

    // A change merged after the review waits for the next Update.
    await evaluate(`${update}.click()`);
    await until(`${dialog}.open && ${dialog}.querySelector('[data-ds-rebuild-title]').textContent.trim() === '2 new changes'`, 'the review opens once more');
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
