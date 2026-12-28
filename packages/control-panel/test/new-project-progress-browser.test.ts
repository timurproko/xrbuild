import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('New project shows progress on its confirmation while the request is pending', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'new-project-progress' });
  const existing = path.join(workspace, 'projects/unsorted/launcher');
  await fs.mkdir(existing, { recursive: true });
  await fs.writeFile(path.join(existing, 'xrb-project.json'), JSON.stringify({ name: 'Launcher', kind: 'app', entry: '.' }));
  await fs.writeFile(path.join(existing, 'index.html'), '<title>Launcher</title>');
  const repo = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort();
  const panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try { await withBrowser(async ({ navigate, evaluate, send, on }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(panel.url, `!!document.querySelector('#new-project')`);
    await evaluate(`document.querySelector('#new-project').click()`);
    await until(`document.querySelector('#ask').open`);
    assert.deepEqual(await evaluate(`(() => {
      const error = document.querySelector('#ask-input-error');
      const close = document.querySelector('#ask-close');
      return [error.className, error.hidden, close.className, close.getAttribute('aria-label'), close.dataset.appIcon, close.hidden];
    })()`), ['ds-help field-error ds-dialog-error-line', true, 'ds-dialog-close ds-dialog-close-corner', 'Close', 'close', false], 'the shared dialog frame shows its error line and, beside Cancel, the corner close');
    await evaluate(`document.querySelector('#ask-ok').click()`);
    await until(`document.querySelector('#ask-input').getAttribute('aria-invalid') === 'true'`);
    assert.deepEqual(await evaluate(`[document.querySelector('#ask-input-error').textContent, document.querySelector('#ask-input-error').hidden, document.activeElement.id]`), ['Enter a project name.', false, 'ask-input'], 'an empty project name shows and focuses its validation error');
    let pausedRequest = '';
    const stopListening = on<{ requestId: string }>('Fetch.requestPaused', ({ requestId }) => { pausedRequest = requestId; });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/projects/new', requestStage: 'Request' }] });
    await evaluate(`(() => { const input = document.querySelector('#ask-input'); input.value = 'Sample project'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    assert.deepEqual(await evaluate(`[document.querySelector('#ask-input').hasAttribute('aria-invalid'), document.querySelector('#ask-input-error').hidden, document.querySelector('#ask-input-hint').hidden]`), [false, true, false], 'editing clears the validation error and restores the hint');
    await evaluate(`document.querySelector('#ask-ok').click()`);
    for (let i = 0; i < 100 && !pausedRequest; i++) await sleep(50);
    assert.ok(pausedRequest, 'the real creation request is pending');
    assert.deepEqual(await evaluate(`[document.querySelector('#ask-ok').textContent, document.querySelector('#ask-ok').getAttribute('aria-busy'), document.querySelector('#ask-ok').disabled, document.querySelector('#ask-cancel').disabled, document.querySelector('#ask-close').disabled]`), ['Creating…', 'true', true, true, true], 'no way out of a pending creation');
    // Chrome only lets a dialog veto Escape after a real user gesture on the page.
    const title = await evaluate(`(() => { const r = document.querySelector('#ask-title').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number };
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...title, button: 'left', clickCount: 1 });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`document.querySelector('#ask').open`), true, 'Escape cannot dismiss a pending creation');
    await send('Fetch.continueRequest', { requestId: pausedRequest });
    await until(`!!document.querySelector('#projects [data-id="sample-project"]')`);
    await send('Fetch.disable');
    stopListening();
  }); } finally { await panel.close(); }
});
