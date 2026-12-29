import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { fixture, git } from './helpers/update-fixture.ts';

// The approved Update choice must keep files untouched on Cancel and save them before applying Update.
test('a held Update opens the review, cancels safely, and shows the saved copy after Update', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90_000 }, async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  const target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  const server = createServer({ repo: f.core.checkout, workspace: dir, port: await freePort() });
  server.panel.desktopSetup = { isBusy: async () => false } as never;
  server.panel.updateDeps = { git: f.runner, outputsReady: async () => true, rebuild: async () => [] };
  server.panel.restartActivities = () => ['Test holds the idle restart'];
  onTeardown(t, async () => { await server.close(); await Promise.all(server.panel.jobs.active().map(job => server.panel.jobs.wait(job))); });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await server.panel.remoteUpdates.check();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch;
      window.fetch = (url, init) => new URL(url, location.href).pathname === '/api/host/setup'
        ? Promise.resolve(Response.json({canBuild: true})) : request(url, init);
    }` });
    const button = `document.querySelector('[data-status-item="update"]')`, dialog = `document.querySelector('dialog[data-ds-update-conflict][open]')`;
    const until = async (condition: string, label: string) => assert.equal(await evaluate(`new Promise(resolve => {
      const end = performance.now() + 9000;
      const check = () => { if (${condition}) resolve(true); else if (performance.now() >= end) resolve(false); else requestAnimationFrame(check); };
      check();
    })`), true, label);
    await navigate(server.url, `${button}?.checkVisibility()`);
    await evaluate(`${button}.click()`);
    await until(`${dialog}?.textContent.includes('shared.txt')`, 'the progress becomes a conflict review');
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
    await evaluate(`${button}.click()`);
    await until(`${dialog}?.textContent.includes('shared.txt')`, 'Update reopens the held review');
    await evaluate(`${dialog}.querySelector('[role=tab][data-tab=log]').click()`);
    await until(`${dialog}.querySelector('[aria-label="Update log"]')?.textContent.includes('held diagnostic')`, 'the reopened review retains the full held log');
    await evaluate(`${dialog}.querySelector('[role=tab][data-tab=files]').click()`);
    await fs.writeFile(path.join(dir, 'shared.txt'), 'New local work\n');
    await Promise.all([
      once(server.panel.jobs, 'end', { signal: t.signal }),
      evaluate(`[...${dialog}.querySelectorAll('.ds-dialog-actions button')].find(button => button.textContent === 'Update').click()`),
    ]);
    await until(`${dialog}?.textContent.includes('The files or remote changed')`, 'changed files are replanned before taking them');
    assert.equal(f.workspace.head(), before);
    assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local work\n');
    await evaluate(`${dialog}.querySelector('.item button').click()`);
    await until(`${dialog}.querySelector('.ds-diff-del')?.textContent === '-New local work'`, 'the revised choice shows the new local content');
    await evaluate(`${dialog}.querySelector('.ds-update-conflict-one button').click()`);
    await Promise.all([
      once(server.panel.jobs, 'end', { signal: t.signal }),
      evaluate(`[...${dialog}.querySelectorAll('.ds-dialog-actions button')].find(button => button.textContent === 'Update').click()`),
    ]);
    await until(`${dialog}?.textContent.includes('Updated from remote')`, 'the same window shows completion');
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
  });
});
