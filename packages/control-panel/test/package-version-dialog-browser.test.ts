import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import type { JobContext } from '../src/jobs.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Build with a version that is already packaged asks one plain question: Cancel or a red Delete, Cancel focused so Enter
// never deletes. Delete sends the same build again with the delete confirmation, and the open progress dialog follows
// that job; Cancel closes everything and sends nothing more. The question covers the progress dialog behind it.
test('the "Version already packaged" dialog: Cancel or a red Delete; Delete continues the build, Cancel changes nothing', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'package-version-dialog-'));
  const project = path.join(workspace, 'projects/Apps/progress');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Progress', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Progress</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  // The job the confirmed request starts: the panel's own runner, so the page follows a real job.
  let context!: JobContext, finish!: () => void;
  const started = new Promise<void>(resolve => {
    server.panel.jobs.start('package', null, 'build and package (Station): progress 0.1.5', async ctx => {
      context = ctx; resolve(); await new Promise<void>(done => { finish = done; });
    });
  });
  await started;
  const job = server.panel.jobs.list().find(item => item.kind === 'package')!;
  const conflict = { error: 'Version 0.1.5 is already packaged (progress.zip, 812 MB). Delete it and build again?', details: { needsConfirm: 'replace-version', version: '0.1.5', suggested: '0.1.6', packages: [{ file: 'progress.zip', sizeBytes: 812 * 1024 * 1024 }] } };
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // The build request: 409 (already packaged) until it carries the delete confirmation, then the running job.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        window.packageCalls = [];
        const originalFetch = window.fetch;
        window.fetch = async (...args) => {
          if (!(String(args[0]).endsWith('/package') && args[1]?.method === 'POST')) return originalFetch(...args);
          const body = JSON.parse(args[1].body); window.packageCalls.push(body);
          return (body.confirm ?? []).includes('replace-version')
            ? new Response(JSON.stringify(${JSON.stringify({ id: job.id, kind: 'package', state: 'running', title: job.title })}), { status: 202, headers: { 'content-type': 'application/json' } })
            : new Response(JSON.stringify(${JSON.stringify(conflict)}), { status: 409, headers: { 'content-type': 'application/json' } });
        };
      ` });
      const until = async (expression: string, message = expression) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      // A real key press: Enter carries its text, as a keyboard sends it, so a focused button activates.
      const press = async (key: string, code: string, keyCode: number) => {
        const text = key === 'Enter' ? String.fromCharCode(13) : undefined;
        await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, ...(text ? { text, unmodifiedText: text } : {}) });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
      };
      const dialog = () => evaluate(`(() => { const d = document.querySelector('#ask'), ok = d.querySelector('#ask-ok'), cancel = d.querySelector('#ask-cancel'), visible = e => !e.hidden && e.getClientRects().length > 0;
        const buttons = [...d.querySelectorAll('#ask-actions button')].filter(visible);
        return { open: d.open, title: d.querySelector('#ask-title').textContent, message: d.querySelector('#ask-message').textContent, field: visible(d.querySelector('#ask-field')),
          buttons: buttons.map(b => b.textContent.trim()), okClass: ok.className, okBackground: getComputedStyle(ok).backgroundColor, err: getComputedStyle(d).getPropertyValue('--err').trim(),
          focused: document.activeElement === cancel ? 'Cancel' : document.activeElement === ok ? 'Delete' : document.activeElement?.id ?? null,
          backdrop: getComputedStyle(d, '::backdrop').backgroundColor, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), progressOpen: document.querySelector('#job-progress').open }; })()`) as Promise<any>;
      const build = async () => {
        await evaluate(`document.querySelector('#act-package').click()`);
        await until(`document.querySelector('#ask').open`, 'the question opens');
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Progress').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#act-package') && !document.querySelector('#act-package').disabled`, 'Build is offered');

      // The question: plain text with the file and size, no version field, Cancel and a red Delete, Cancel focused.
      await build();
      const asked = await dialog();
      assert.equal(asked.title, 'Version already packaged');
      assert.equal(asked.message, 'Version 0.1.5 is already packaged (progress.zip, 812 MB). Delete it and build again?');
      assert.equal(asked.field, false, 'no version to type');
      assert.deepEqual(asked.buttons, ['Cancel', 'Delete']);
      assert.match(asked.okClass, /\bdanger-solid\b/, "the design system's destructive button");
      assert.equal(asked.okBackground, await evaluate(`(() => { const probe = document.createElement('div'); probe.style.background = getComputedStyle(document.querySelector('#ask')).getPropertyValue('--err'); document.body.append(probe); const c = getComputedStyle(probe).backgroundColor; probe.remove(); return c; })()`), 'Delete is red');
      assert.equal(asked.focused, 'Cancel', 'Cancel has the focus');
      assert.equal(asked.progressOpen, true, 'the progress dialog waits behind it');
      // It covers the progress dialog: the page's own background, opaque, not the see-through scrim.
      assert.ok(/^rgb\(/.test(asked.backdrop), `the dialog behind does not show through (${asked.backdrop})`);
      await send('Page.captureScreenshot', { format: 'png' }).then(async (shot: any) => {
        const out = process.env.XRB_PROOF_DIR; if (out) await fs.writeFile(path.join(out, 'version-already-packaged.png'), Buffer.from(shot.data, 'base64'));
      });

      // Enter on the focused Cancel cancels: nothing more is sent, the build stops, nothing is deleted.
      await press('Enter', 'Enter', 13);
      await until(`!document.querySelector('#ask').open && !document.querySelector('#job-progress').open`, 'Enter cancels and closes both dialogs');
      assert.equal(await evaluate(`window.packageCalls.length`), 1, 'Cancel sends nothing more');
      await until(`!document.querySelector('#act-package').disabled`, 'Build is offered again');

      // Escape cancels too.
      await build();
      await press('Escape', 'Escape', 27);
      await until(`!document.querySelector('#ask').open && !document.querySelector('#job-progress').open`, 'Escape cancels');
      assert.equal(await evaluate(`window.packageCalls.length`), 2);
      await until(`!document.querySelector('#act-package').disabled`, 'Build is offered again');

      // Delete: the same build request again, now with the delete confirmation; the progress dialog follows that job.
      await build();
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`window.packageCalls.length === 4`, 'Delete sends the build again');
      const calls = await evaluate(`window.packageCalls`) as any[];
      assert.deepEqual(calls[3].confirm, ['replace-version']);
      assert.equal(calls[3].version, calls[2].version, 'the same version, no new one');
      await until(`!document.querySelector('#ask').open && document.querySelector('#job-progress').open`, 'the build goes on in its dialog');
      context.line('Deleting the existing package of version 0.1.5: progress.zip (812 MB)');
      await until(`document.querySelector('#job-progress').textContent.includes('Deleting the existing package of version 0.1.5')`, 'the dialog shows the same job');
    });
  } finally {
    finish?.();
    await server.panel.jobs.wait(job);
    await server.close();
    await fs.rm(workspace, { recursive: true, force: true });
  }
});
