import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('a job log shows every line, follows only at its end, and scrolled up offers an arrow back to the latest output', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const root = path.resolve(import.meta.dirname, '../../..'), parent = process.env.XRB_TEST_ROOT ?? path.join(root, '.artifacts');
  await fs.mkdir(parent, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(parent, 'log-follow-')), port = await freePort();
  const panel = createServer({ repo: root, workspace, port, developerMode: true });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(panel.url, `!!document.querySelector('#jobs')`);
      await evaluate(`(async () => {
        const { rebuildProgressDialog } = await import('/rebuild-dialog.js');
        window.progress = rebuildProgressDialog();
        window.lines = Array.from({ length: 120 }, (_, i) => 'build line ' + i);
        window.render = () => progress.show({ id: 7, kind: 'host-rebuild', state: 'running', lines: [...lines] });
        render();
      })()`);
      const log = `document.querySelector('[data-xrb-rebuild-output]')`, jump = `${log}.parentElement.querySelector('.xrb-log-jump')`;
      const view = () => evaluate(`(() => { const p = ${log}, j = ${jump}; return { lines: p.textContent.split('\\n').length, atEnd: p.scrollHeight - p.clientHeight - p.scrollTop <= 8, top: p.scrollTop, jump: !!j && !j.hidden && getComputedStyle(j).display !== 'none' }; })()`);
      await sleep(100);
      let v: any = await view();
      assert.equal(v.lines, 120, 'every line shows, not the last few');
      assert.equal(v.atEnd, true, 'a new log starts at its latest line');
      assert.equal(v.jump, false, 'no arrow while at the end');
      await evaluate(`${log}.scrollTop = 0; ${log}.dispatchEvent(new Event('scroll'))`); await sleep(100);
      assert.equal((await view()).jump, true, 'scrolled up, the arrow shows');
      await evaluate(`lines.push('build line 120', 'build line 121'); render()`); await sleep(100);
      v = await view();
      assert.equal(v.top, 0, 'new output does not pull a scrolled-up log down');
      assert.equal(v.jump, true);
      await evaluate(`${jump}.click()`); await sleep(100);
      v = await view();
      assert.equal(v.atEnd, true, 'the arrow jumps to the latest output');
      assert.equal(v.jump, false, 'and hides');
      await evaluate(`lines.push('build line 122'); render()`); await sleep(100);
      v = await view();
      assert.equal(v.atEnd, true, 'at the end again, new output is followed');
      assert.match(await evaluate(`${log}.textContent`), /build line 122$/);
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});

test('a job log filled while its card or the console is closed opens at its latest output', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const root = path.resolve(import.meta.dirname, '../../..'), parent = process.env.XRB_TEST_ROOT ?? path.join(root, '.artifacts');
  await fs.mkdir(parent, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(parent, 'log-open-')), port = await freePort();
  const panel = createServer({ repo: root, workspace, port, developerMode: true });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(panel.url, `!!document.querySelector('#jobs')`);
      // A Jobs card in a hidden console: its log has no height while the job's output arrives, the first time included.
      await evaluate(`(async () => {
        const { followLog } = await import('/job-log.js');
        const console = document.createElement('section');
        console.id = 'hidden-console'; console.hidden = true;
        console.innerHTML = '<details id="closed-job" open><summary>output</summary><div class="xrb-copy-block"><pre class="log" style="height:120px;overflow:auto"></pre></div></details>';
        document.body.append(console);
        window.closedLog = followLog(console.querySelector('pre'));
        closedLog.toEnd();
        closedLog.show(Array.from({ length: 200 }, (_, i) => 'zip entry ' + i).join('\\n'));
        closedLog.show(Array.from({ length: 220 }, (_, i) => 'zip entry ' + i).join('\\n'));
      })()`);
      await sleep(100);
      await evaluate(`document.querySelector('#hidden-console').hidden = false`); await sleep(200);
      const v: any = await evaluate(`(() => { const p = document.querySelector('#closed-job pre'), j = p.parentElement.querySelector('.xrb-log-jump'); return { atEnd: p.scrollTop > 0 && p.scrollHeight - p.clientHeight - p.scrollTop <= 8, jump: !j.hidden }; })()`);
      assert.equal(v.atEnd, true, 'opening the console shows the latest output');
      assert.equal(v.jump, false, 'with no arrow, since it follows');
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
