import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('a duplicate section name needs acknowledgement and cannot be dismissed with Escape', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'section-duplicate-dialog' });
  for (const [section, name] of [['Demos', 'example'], ['Unsorted', 'loose']]) {
    const dir = path.join(workspace, 'projects', section, name);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name, kind: 'app', entry: 'dist' }));
  }
  await fs.writeFile(path.join(workspace, 'xrb-panel.json'), JSON.stringify({ sections: [{ name: 'Demos', items: ['example'] }] }));
  const port = await freePort(), panel = createServer({ repo: path.join(workspace, 'core'), workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try { await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(panel.url, `!!document.querySelector('.sec[data-sec="-1"] .sec-name')`);
    await evaluate(`document.querySelector('.sec[data-sec="-1"] .sec-head').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await until(`!!document.querySelector('[data-name-input]')`);
    await evaluate(`document.querySelector('[data-name-input]').value='Demos';document.querySelector('[data-name-apply]').click()`);
    await until(`document.querySelector('#ask').open`);
    assert.deepEqual(await evaluate(`[document.querySelector('#ask-title').textContent, document.querySelector('#ask-message').textContent, document.querySelector('#ask-cancel').hidden, document.activeElement.id]`), ['Section exists', 'There is already a section named "demos".', true, 'ask-ok']);
    // Chrome only lets a dialog veto Escape after a real user gesture on the page.
    const title = await evaluate(`(() => { const r = document.querySelector('#ask-title').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number };
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...title, button: 'left', clickCount: 1 });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`document.querySelector('#ask').open`), true, 'Escape does not dismiss the notice');
    await evaluate(`document.querySelector('#ask-ok').click()`);
    await until(`!document.querySelector('#ask').open && !!document.querySelector('.sec[data-sec="-1"] .sec-name')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.sec-name')].map(element => element.textContent)`), ['Demos', 'Unsorted'], 'acknowledging the notice leaves sections unchanged');
  }); } finally { await panel.close(); }
});
