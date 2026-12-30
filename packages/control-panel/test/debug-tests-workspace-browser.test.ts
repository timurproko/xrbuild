import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// A workspace app whose name is longer than the space right of the App dropdown in a 390 px window.
const LONG_APP = 'Warehouse Picking Trainer for Meta Quest 3';

async function panel(t: any) {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-tests-workspace' });
  const dir = path.join(workspace, 'projects/unsorted/picking-trainer');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: LONG_APP, kind: 'app', entry: '.' }));
  await fs.writeFile(path.join(dir, 'index.html'), '<html><body>fixture</body></html>');
  const server = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); t.after(() => server.close());
  return server;
}
const until = async (evaluate: (expression: string) => Promise<unknown>, expression: string) => {
  for (const end = Date.now() + 20000; Date.now() < end;) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(expression);
};
// Each label's text as line boxes: a label that wraps returns one rectangle per line.
const OPTION_LINES = `Array.from(document.querySelectorAll('.dropdown-list [role=option]')).map(option=>{const label=option.querySelector('.ds-option-label'),range=document.createRange();range.selectNodeContents(label);return {label:label.textContent,lines:range.getClientRects().length};})`;
const LIST_BOX = `(()=>{const r=document.querySelector('.dropdown-list').getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth};})()`;

// The captain's report: in a narrow window the Debug workspace list wrapped its selected option as "Overla / y". They asked
// for options on one line, the list growing to its longest label, Overlay first and the default, and Test renamed Tests.
test('Debug opens on Overlay and its workspace list shows Overlay then Tests, each on one line, in a 390 px window', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, mobile: false, deviceScaleFactor: 1 });
    await navigate(server.url + 'debug/', `!!document.querySelector('[aria-label="Debug workspace"]')`);
    assert.equal(await evaluate(`document.querySelector('[aria-label="Debug workspace"]').textContent.trim()`), 'Overlay');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Test catalog"]')?.getClientRects().length ?? 0`), 0, 'Overlay shows the board, not the Tests workspace');
    await evaluate(`document.querySelector('[aria-label="Debug workspace"]').click()`);
    await until(evaluate, `document.querySelectorAll('.dropdown-list [role=option]').length===2`);
    assert.deepEqual(await evaluate(OPTION_LINES), [{ label: 'Overlay', lines: 1 }, { label: 'Tests', lines: 1 }]);
    const list = await evaluate(LIST_BOX) as { left: number; right: number; viewport: number };
    assert.ok(list.left >= 0 && list.right <= list.viewport, `the open list stays inside the window: ${JSON.stringify(list)}`);
  });
});

// The brief: long lists must still fit narrow windows once options stay on one line.
test('a long app name stays on one line inside a 390 px window and shows whole at 1440 px', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const openApps = async () => {
      await evaluate(`document.querySelector('[name="test-app"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(evaluate, `Array.from(document.querySelectorAll('.dropdown-list [role=option]')).some(o=>o.textContent.includes(${JSON.stringify(LONG_APP)}))`);
    };
    const longOption = `Array.from(document.querySelectorAll('.dropdown-list [role=option] .ds-option-label')).find(l=>l.textContent===${JSON.stringify(LONG_APP)})`;
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(server.url + 'debug/#test', `!!document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list-item')`);
      await openApps();
      const label = await evaluate(`(()=>{const label=${longOption},range=document.createRange();range.selectNodeContents(label);return {lines:range.getClientRects().length,clipped:label.scrollWidth>label.clientWidth};})()`) as { lines: number; clipped: boolean };
      assert.equal(label.lines, 1, `${width} px: the long name keeps one line`);
      if (width === 1440) assert.equal(label.clipped, false, 'with room to spare the list grows to the whole name');
      const list = await evaluate(LIST_BOX) as { left: number; right: number; viewport: number };
      assert.ok(list.left >= 0 && list.right <= list.viewport, `${width} px: the open list stays inside the window: ${JSON.stringify(list)}`);
    }
  });
});

// The captain asked for a chevron on each Tests group header that folds its tests, right-aligned with the step counts.
test('Tests groups fold by click, Enter and Space, keep the selection, stay folded after reload and align the chevron with the counts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const header = (title: string) => `Array.from(document.querySelectorAll('[aria-label="Test catalog"] .ds-sidebar-list-fold')).find(b=>b.textContent.trim()===${JSON.stringify(title)})`;
    const rows = (title: string) => `${header(title)}.closest('.ds-sidebar-list-section').querySelector('.ds-sidebar-list-items')`;
    const press = async (key: string, code: string, keyCode: number) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
    };
    const alignment = `(()=>{const chevron=${header('Headset')}.querySelector('.card-chevron').getBoundingClientRect(),count=document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list-item small').getBoundingClientRect();return {chevron:chevron.right,count:count.right};})()`;
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(server.url + 'debug/#test', `!!document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list-fold')`);
      for (const scrolled of [false, true]) {
        await evaluate(`document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list').scrollTop=${scrolled ? 40 : 0}`);
        const { chevron, count } = await evaluate(alignment) as { chevron: number; count: number };
        assert.ok(Math.abs(chevron - count) <= 1, `${width} px${scrolled ? ', scrolled' : ''}: chevron right ${chevron} lines up with count right ${count}`);
      }
    }
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[aria-label="Test catalog"] .ds-sidebar-list-fold')).map(b=>[b.textContent.trim(),b.getAttribute('aria-expanded')])`),
      [['Headset', 'true'], ['Desktop', 'true'], ['Cross-platform', 'true']], 'groups start open');
    await evaluate(`Array.from(document.querySelectorAll('[aria-label="Test catalog"] .ds-sidebar-list-item')).find(b=>b.querySelector('code').textContent==='handpresets').click()`);
    await evaluate(`${header('Desktop')}.click()`);
    assert.equal(await evaluate(`${header('Desktop')}.getAttribute('aria-expanded')`), 'false');
    assert.equal(await evaluate(`${rows('Desktop')}.getClientRects().length`), 0, 'a folded group hides its tests');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list-item[aria-current="true"] code').textContent`), 'handpresets', 'folding keeps the selected test');
    await navigate(server.url + 'debug/#test', `!!document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list-fold')`);
    assert.equal(await evaluate(`${header('Desktop')}.getAttribute('aria-expanded')`), 'false', 'the fold is remembered');
    await evaluate(`${header('Desktop')}.focus()`);
    await press('Enter', 'Enter', 13);
    await until(evaluate, `${header('Desktop')}.getAttribute('aria-expanded')==='true'`);
    await press(' ', 'Space', 32);
    await until(evaluate, `${header('Desktop')}.getAttribute('aria-expanded')==='false'`);
  });
});

// The captain asked that Platform follow the selected test: one platform is chosen and locked, a cross-platform test offers
// its own platforms and brings back the person's last choice.
test('Platform follows the selected test and keeps the last cross-platform choice', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 });
    await navigate(server.url + 'debug/#test', `!!document.querySelector('[aria-label="Test catalog"] .ds-sidebar-list-item')`);
    const choose = (title: string) => evaluate(`Array.from(document.querySelectorAll('[aria-label="Test catalog"] .ds-sidebar-list-item')).find(b=>b.querySelector('code').previousElementSibling.textContent===${JSON.stringify(title)}).click()`);
    const platforms = () => evaluate(`Array.from(document.querySelectorAll('[aria-label="Platform"] button')).map(b=>[b.textContent,b.getAttribute('aria-pressed'),b.disabled])`);
    await choose('Hands');
    await until(evaluate, `document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')?.textContent==='Desktop'`);
    assert.deepEqual(await platforms(), [['Desktop', 'true', true], ['Browser', 'false', true], ['Headset', 'false', true]]);
    await choose('Headset VR and MR');
    await until(evaluate, `document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')?.textContent==='Headset'`);
    assert.deepEqual(await platforms(), [['Desktop', 'false', true], ['Browser', 'false', true], ['Headset', 'true', true]]);
    await choose('App launch');
    await until(evaluate, `!document.querySelector('[aria-label="Platform"] button').disabled`);
    await evaluate(`Array.from(document.querySelectorAll('[aria-label="Platform"] button')).find(b=>b.textContent==='Browser').click()`);
    await choose('Hands');
    await until(evaluate, `document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')?.textContent==='Desktop'`);
    await choose('App launch');
    await until(evaluate, `document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')?.textContent==='Browser'`);
    assert.deepEqual(await platforms(), [['Desktop', 'false', false], ['Browser', 'true', false], ['Headset', 'false', false]]);
    await navigate(server.url + 'debug/#test', `!!document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')`);
    await choose('App launch');
    await until(evaluate, `document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')?.textContent==='Browser'`);
  });
});
