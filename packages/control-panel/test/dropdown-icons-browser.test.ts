import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const until = async (evaluate: (expression: string) => Promise<unknown>, expression: string) => {
  for (const end = Date.now() + 20000; Date.now() < end;) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(expression);
};
const dropdown = (name: string) => `document.querySelector('[name="${name}"]').closest('.dropdown')`;
const close = `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`;

// The captain asked for app icons in a dropdown, built as a shared option: each icon before its name in the list and in
// the closed button, rows the same height and spacing, nothing waiting or moving, and the Apps list's fallback.
test('dropdown icons sit before labels, keep row height and inset, show as the list opens, and fall back when one fails', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'dropdown-icons' });
  const server = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, mobile: false, deviceScaleFactor: 1 });
    await navigate(`${server.url}design?page=select`, `!!${dropdown('sample-app-icons')}?.querySelector('.dropdown-btn img')`);
    // Both sample apps' icons are requested when the page draws, before anyone opens the list.
    await until(evaluate, `['sample-app-blue','sample-app-green'].every(name=>performance.getEntriesByType('resource').some(entry=>entry.name.includes('/gallery/fixtures/'+name+'.svg')&&entry.responseEnd>0))`);

    const button = await evaluate(`(()=>{const icons=${dropdown('sample-app-icons')}.querySelector('.dropdown-btn'),plain=${dropdown('sample-select')}.querySelector('.dropdown-btn'),img=icons.firstElementChild;
      return {first:img.className,src:img.getAttribute('src'),next:img.nextElementSibling.textContent,height:icons.getBoundingClientRect().height,plainHeight:plain.getBoundingClientRect().height};})()`) as Record<string, string | number>;
    assert.equal(button.first, 'ds-option-icon', 'the closed button starts with the chosen option’s icon');
    assert.equal(button.src, '/gallery/fixtures/sample-app-green.svg');
    assert.equal(button.next, 'Another app');
    assert.equal(button.height, button.plainHeight, 'the icon does not make the button taller');

    // Opened and read in one task: an icon still loading would show as incomplete here.
    const rows = await evaluate(`(()=>{${dropdown('sample-app-icons')}.querySelector('.dropdown-btn').click();
      return Array.from(document.querySelectorAll('.dropdown-list [role=option]')).map(option=>{const img=option.querySelector('img.ds-option-icon'),label=option.querySelector('.ds-option-label'),box=img.getBoundingClientRect();
        return {label:label.textContent,shown:img.complete&&img.naturalWidth>0,before:img.nextElementSibling===label,width:box.width,height:box.height,line:parseFloat(getComputedStyle(label).lineHeight),
          inset:box.left-option.getBoundingClientRect().left,row:option.getBoundingClientRect().height};});})()`) as { label: string; shown: boolean; before: boolean; width: number; height: number; line: number; inset: number; row: number }[];
    assert.deepEqual(rows.map(row => row.label), ['Sample app', 'Another app', 'Icon that failed to load']);
    assert.deepEqual(rows.slice(0, 2).map(row => row.shown), [true, true], 'loaded icons show as soon as the list opens');
    for (const row of rows) {
      assert.ok(row.before, `${row.label}: the icon comes before the label`);
      // Layout keeps sizes in 1/64 px steps, so a 21.6 px line draws a 21.578 px box.
      assert.ok(Math.abs(row.width - row.line) < 0.05 && row.width === row.height, `${row.label}: the icon is one line of text tall and square: ${row.width}×${row.height}, line ${row.line}`);
    }
    await evaluate(close);

    await evaluate(`${dropdown('sample-select')}.querySelector('.dropdown-btn').click()`);
    const plain = await evaluate(`Array.from(document.querySelectorAll('.dropdown-list [role=option]')).map(option=>({row:option.getBoundingClientRect().height,inset:option.querySelector('.ds-option-label').getBoundingClientRect().left-option.getBoundingClientRect().left}))`) as { row: number; inset: number }[];
    await evaluate(close);
    for (const row of rows) {
      assert.equal(row.row, plain[0]!.row, `${row.label}: the row keeps a plain row's height`);
      assert.equal(row.inset, plain[0]!.inset, `${row.label}: the icon starts where a plain label starts`);
    }

    await evaluate(`${dropdown('sample-app-icons')}.querySelector('.dropdown-btn').click()`);
    await until(evaluate, `(()=>{const img=Array.from(document.querySelectorAll('.dropdown-list [role=option]')).at(-1).querySelector('img');return img.getAttribute('src')==='/shared/app-icon-fallback.svg'&&img.complete&&img.naturalWidth>0;})()`);
  });
});
