import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('an unselected text tab shows the shared control hover fill behind its label', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'tabs-hover-'));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await navigate(server.url, `document.querySelectorAll('.nav-tabs .xrb-tab').length >= 2 && !!document.querySelector('button.xrb-icon-button')`);
      const hover = async (target: string) => {
        const point = await evaluate(`(() => { const r = (${target}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await sleep(250);
      };
      const tab = (selected: boolean) => `[...document.querySelectorAll('.nav-tabs .xrb-tab')].find(t => (t.getAttribute('aria-selected') === 'true') === ${selected})`;
      const fill = (target: string) => evaluate(`(() => { const t = ${target}, s = getComputedStyle(t, '::before'), r = t.getBoundingClientRect();
        return { shown: s.opacity, color: s.backgroundColor, radius: s.borderRadius, inside: parseFloat(s.height) < r.height, wider: parseFloat(s.width) > r.width, own: getComputedStyle(t).backgroundColor }; })()`);
      const icon = `[...document.querySelectorAll('button.xrb-icon-button')].find(b => b.getBoundingClientRect().width > 0 && !b.disabled)`;
      await hover(icon);
      const reference = await evaluate(`getComputedStyle(${icon}).backgroundColor`);
      assert.equal((await fill(tab(false))).shown, '0', 'no fill at rest');
      await hover(tab(false));
      assert.deepEqual(await fill(tab(false)), { shown: '1', color: reference, radius: '6px', inside: true, wider: true, own: 'rgba(0, 0, 0, 0)' }, 'the hover fill matches the shared icon button hover and stays inside the tab row');
      await hover(tab(true));
      assert.equal((await fill(tab(true))).shown, '0', 'the selected tab keeps only its underline');
    });
  } finally {
    await new Promise<void>(r => server.server.close(() => r())); server.server.closeAllConnections?.();
    await fs.rm(workspace, { recursive: true, force: true });
  }
});
