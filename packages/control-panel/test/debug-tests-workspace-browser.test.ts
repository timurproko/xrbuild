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

// A workspace app whose name is wider than a 390 px window, so the App list must stop at the window's edge and cut it there.
const LONG_APP = 'Warehouse Picking and Packing Trainer for Meta Quest 3 and Quest Pro';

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
// The fixture's navigate waits for a new document, which a URL differing only in its fragment never loads: each visit
// to the Tests workspace names itself in the query.
let visits = 0;
const testsPage = (server: { url: string }) => `${server.url}debug/?visit=${++visits}#test`;
const until = async (evaluate: (expression: string) => Promise<unknown>, expression: string) => {
  for (const end = Date.now() + 20000; Date.now() < end;) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(expression);
};
// Each label's text as line boxes: a label that wraps returns one rectangle per line.
// Chrome gives a label cut with an ellipsis a second box on the same line, so lines are counted by their tops.
const LINES = `new Set(Array.from(range.getClientRects(),box=>Math.round(box.top))).size`;
const OPTION_LINES = `Array.from(document.querySelectorAll('.dropdown-list [role=option]')).map(option=>{const label=option.querySelector('.ds-option-label'),range=document.createRange();range.selectNodeContents(label);return {label:label.textContent,lines:${LINES}};})`;
const LIST_BOX = `(()=>{const r=document.querySelector('.dropdown-list').getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth};})()`;

// The captain's report: in a narrow window the Debug workspace list wrapped its selected option as "Overla / y". They asked
// for options on one line, the list growing to its longest label, Overlay first and the default, and Test renamed Tests.
test('Debug opens on Overlay and its workspace list shows Overlay then Tests, each on one line, in a 390 px window', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, mobile: false, deviceScaleFactor: 1 });
    await navigate(server.url + 'debug/', `!!document.querySelector('[aria-label="Debug workspace"]')`);
    assert.equal(await evaluate(`document.querySelector('[aria-label="Debug workspace"]').textContent.trim()`), 'Overlay');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Case catalog"]')?.getClientRects().length ?? 0`), 0, 'Overlay shows the board, not the Tests workspace');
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
      await navigate(testsPage(server), `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
      await openApps();
      const label = await evaluate(`(()=>{const label=${longOption},range=document.createRange();range.selectNodeContents(label);return {lines:${LINES},clipped:label.scrollWidth>label.clientWidth};})()`) as { lines: number; clipped: boolean };
      assert.equal(label.lines, 1, `${width} px: the long name keeps one line`);
      assert.equal(label.clipped, width === 390, width === 390 ? 'a name wider than the window is cut at its edge' : 'with room to spare the list grows to the whole name');
      const list = await evaluate(LIST_BOX) as { left: number; right: number; viewport: number };
      assert.ok(list.left >= 0 && list.right <= list.viewport, `${width} px: the open list stays inside the window: ${JSON.stringify(list)}`);
    }
  });
});

// The captain asked for a chevron on each Cases group header that folds its tests, right-aligned with the step counts.
test('Case groups fold by click, Enter and Space, keep the selection, stay folded after reload and align the chevron with the counts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const header = (title: string) => `Array.from(document.querySelectorAll('[aria-label="Case catalog"] .ds-sidebar-list-fold')).find(b=>b.textContent.trim()===${JSON.stringify(title)})`;
    const rows = (title: string) => `${header(title)}.closest('.ds-sidebar-list-section').querySelector('.ds-sidebar-list-items')`;
    // A key event carries its text, as a real key press does: Chrome activates a button on Enter's typed character.
    const press = async (key: string, code: string, keyCode: number, text: string) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
    };
    const alignment = `(()=>{const chevron=${header('Headset')}.querySelector('.card-chevron').getBoundingClientRect(),count=document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item small').getBoundingClientRect();return {chevron:chevron.right,count:count.right};})()`;
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(testsPage(server), `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-fold')`);
      for (const scrolled of [false, true]) {
        await evaluate(`document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list').scrollTop=${scrolled ? 40 : 0}`);
        const { chevron, count } = await evaluate(alignment) as { chevron: number; count: number };
        assert.ok(Math.abs(chevron - count) <= 1, `${width} px${scrolled ? ', scrolled' : ''}: chevron right ${chevron} lines up with count right ${count}`);
      }
    }
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[aria-label="Case catalog"] .ds-sidebar-list-fold')).map(b=>[b.textContent.trim(),b.getAttribute('aria-expanded')])`),
      [['Headset', 'true'], ['Desktop', 'true'], ['Cross-platform', 'true']], 'groups start open');
    await evaluate(`Array.from(document.querySelectorAll('[aria-label="Case catalog"] .ds-sidebar-list-item')).find(b=>b.querySelector('code').textContent==='handpresets').click()`);
    await evaluate(`${header('Desktop')}.click()`);
    assert.equal(await evaluate(`${header('Desktop')}.getAttribute('aria-expanded')`), 'false');
    assert.equal(await evaluate(`${rows('Desktop')}.getClientRects().length`), 0, 'a folded group hides its tests');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item[aria-current="true"] code').textContent`), 'handpresets', 'folding keeps the selected test');
    await evaluate(`${rows('Headset')}.querySelector('button').click()`);
    await navigate(testsPage(server), `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-fold')`);
    assert.equal(await evaluate(`${header('Desktop')}.getAttribute('aria-expanded')`), 'false', 'an unselected group still remembers its fold');
    await evaluate(`${header('Desktop')}.focus()`);
    await press('Enter', 'Enter', 13, '\r');
    await until(evaluate, `${header('Desktop')}.getAttribute('aria-expanded')==='true'`);
    await press(' ', 'Space', 32, ' ');
    await until(evaluate, `${header('Desktop')}.getAttribute('aria-expanded')==='false'`);
  });
});

// The captain asked that Platform follow the selected test: one platform is chosen and locked, a cross-platform test offers
// its own platforms and brings back the person's last choice.
test('Platform follows the selected test and keeps the last cross-platform choice', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 });
    await navigate(testsPage(server), `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
    const choose = (title: string) => evaluate(`Array.from(document.querySelectorAll('[aria-label="Case catalog"] .ds-sidebar-list-item')).find(b=>b.querySelector('code').previousElementSibling.textContent===${JSON.stringify(title)}).click()`);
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
    await navigate(testsPage(server), `!!document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')`);
    await choose('App launch');
    await until(evaluate, `document.querySelector('[aria-label="Platform"] button[aria-pressed="true"]')?.textContent==='Browser'`);
  });
});

// The captain asked for each app's icon before its name in the Tests App list and its closed button, from the same
// source as the Apps list, so an app looks the same on both pages.
test('the Tests App list and its button show each app with the icon the Apps list shows', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 });
    await navigate(server.url, `!document.body.classList.contains('workspace-pending') && document.querySelectorAll('.proj img[src]').length===4`);
    const apps = await evaluate(`Object.fromEntries(Array.from(document.querySelectorAll('.proj')).map(row=>[row.querySelector('.name').textContent,row.querySelector('img').getAttribute('src')]))`) as Record<string, string>;
    assert.deepEqual(Object.keys(apps).sort(), ['Launcher', 'UI Kit', 'Voice Assistant', LONG_APP].sort());
    await navigate(testsPage(server), `!!document.querySelector('[name="test-app"]')?.closest('.dropdown').querySelector('.dropdown-btn img')`);
    const button = await evaluate(`(()=>{const img=document.querySelector('[name="test-app"]').closest('.dropdown').querySelector('.dropdown-btn').firstElementChild;return [img.nextElementSibling.textContent,img.getAttribute('src')];})()`) as [string, string];
    // Alone on its row, the App dropdown runs the Run card's full width, as the captain asked of every lone dropdown.
    const [appWidth, rowWidth] = await evaluate(`(()=>{const dropdown=document.querySelector('[name="test-app"]').closest('.dropdown'),grid=dropdown.closest('.ds-grid');return [dropdown.getBoundingClientRect().width,grid.getBoundingClientRect().width];})()`) as [number, number];
    assert.equal(appWidth, rowWidth, 'the App dropdown fills its row');
    assert.equal(button[1], apps[button[0]], `the button shows ${button[0]} with its Apps icon`);
    await evaluate(`document.querySelector('[name="test-app"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    await until(evaluate, `document.querySelectorAll('.dropdown-list [role=option] img.ds-option-icon').length===4`);
    assert.deepEqual(await evaluate(`Object.fromEntries(Array.from(document.querySelectorAll('.dropdown-list [role=option]')).map(option=>[option.querySelector('.ds-option-label').textContent,option.querySelector('img.ds-option-icon').getAttribute('src')]))`), apps);
    await until(evaluate, `Array.from(document.querySelectorAll('.dropdown-list [role=option] img.ds-option-icon')).every(img=>img.complete&&img.naturalWidth>0)`);
  });
});

// The captain's pictures: the Results card's three-dot menu sat too high and too far from the right edge. They asked for
// it centred in its header row and at the right inset of the panel's other cards, such as Apps' Display card.
test('the Results menu sits centred in its tab row at the right inset of the Display card, at 390 and 1440 px', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  // The last icon of a card's header row: how far its centre sits from the row's, and its inset from the card's right edge.
  const place = (row: string) => `(()=>{const row=${row},card=row.closest('.card'),icons=[...row.querySelectorAll('button,a')].filter(e=>e.getClientRects().length),icon=icons[icons.length-1];
    const r=row.getBoundingClientRect(),i=icon.getBoundingClientRect(),c=card.getBoundingClientRect();
    return {label:icon.getAttribute('aria-label'),offset:Math.round((i.top+i.height/2-(r.top+r.height/2))*4)/4,inset:Math.round((c.right-i.right)*4)/4,padding:parseFloat(getComputedStyle(card).paddingRight)};})()`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');` });
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(`${server.url}?visit=${++visits}`, `!!document.querySelector('#component-settings .component-settings-card .ds-card-heading button')`);
      const display = await evaluate(place(`document.querySelector('#component-settings .component-settings-card .ds-card-heading')`)) as { label: string; offset: number; inset: number; padding: number };
      await navigate(testsPage(server), `!!document.querySelector('[role=tablist][aria-label="Test results"]')`);
      const results = await evaluate(place(`document.querySelector('[role=tablist][aria-label="Test results"]')`)) as { label: string; offset: number; inset: number; padding: number };
      assert.equal(results.label, 'Actions', `${width} px: the menu is the Results row's last icon`);
      // At 390 px the Tests cards keep their narrower 12 px padding, so the menu matches Display's place within the padding.
      assert.deepEqual([results.offset, results.padding - results.inset], [display.offset, display.padding - display.inset], `${width} px: the menu sits as Display's ${display.label} does`);
      if (width === 1440) assert.equal(results.inset, display.inset, 'with the same card padding, the same inset from the edge');
    }
  });
});

// The captain's pictures: the Tests catalog header had more space above it than the Apps sidebar's and a line inset on
// both sides, unlike its own search row. They asked for the Apps header's height, top space, side padding and full-width
// line, with search opening in place, and for the header to read Cases. Later they asked for one search bar: Apps' showed
// no line under its open search and cut off its placeholder, which now reads Search projects.
test('the Cases header matches the Apps sidebar header at 390 and 1440 px, opening search moves neither it nor the list, and both searches draw one line', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const server = await panel(t);
  // A sidebar's first row against the sidebar card: its height, its edges' insets, the width of the line under it inside
  // the card's borders, and where the list below it starts.
  const head = (sidebar: string) => `(()=>{const nav=${sidebar},row=nav.firstElementChild,n=nav.getBoundingClientRect(),r=row.getBoundingClientRect(),s=getComputedStyle(nav),list=nav.querySelector('.ds-sidebar-list');
    return {height:r.height,top:r.top-n.top,left:r.left-n.left-parseFloat(s.borderLeftWidth),right:n.right-parseFloat(s.borderRightWidth)-r.right,line:getComputedStyle(row).borderBottomWidth,list:list.getBoundingClientRect().top-n.top};})()`;
  const cases = `document.querySelector('[aria-label="Case catalog"]')`;
  // An open search's line against its strip: drawn once it spans the whole strip, as the strip's enhancement places it.
  const line = (strip: string) => `(()=>{const s=${strip},i=s?.querySelector('.ds-tab-indicator');if(!i)return null;const r=i.getBoundingClientRect(),b=s.getBoundingClientRect(),c=getComputedStyle(i);
    return {height:r.height,left:Math.round(r.left-b.left-s.clientLeft),width:Math.round(r.width),strip:s.clientWidth,color:c.borderBottomColor,shown:c.visibility==='visible'&&c.opacity==='1'};})()`;
  const spanned = (strip: string) => `(()=>{const l=${line(strip)};return !!l&&l.width===l.strip;})()`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');` });
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(`${server.url}?visit=${++visits}`, `!!document.querySelector('[data-ds-tabs-id="project-inventory"]')`);
      const apps = await evaluate(head(`document.querySelector('[data-ds-tabs-id="project-inventory"]').closest('.ds-workspace-sidebar')`)) as Record<string, number | string>;
      await evaluate(`document.querySelector('#search-open').click()`);
      await until(evaluate, spanned(`document.querySelector('.ds-search-bar')`));
      assert.deepEqual(await evaluate(`(()=>{const input=document.querySelector('.ds-search-bar input[type=search]');const s=getComputedStyle(input),pen=document.createElement('canvas').getContext('2d');pen.font=s.font;return [input.getAttribute('aria-label'),input.placeholder,pen.measureText(input.placeholder).width<=input.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)];})()`), ['Search projects', 'Search projects', true], `${width} px: Apps' search reads Search projects, whole`);
      const appsLine = await evaluate(line(`document.querySelector('.ds-search-bar')`)) as Record<string, number | string | boolean>;
      assert.deepEqual([appsLine.height, appsLine.left, appsLine.shown], [1, 0, true], `${width} px: Apps' open search draws its thin line from edge to edge`);
      await evaluate(`document.querySelector('#search-close').click()`);
      await until(evaluate, `!!document.querySelector('[data-ds-tabs-id="project-inventory"]')`);
      await navigate(testsPage(server), `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
      assert.deepEqual(await evaluate(`[...${cases}.querySelectorAll('[role=tab]')].map(tab=>[tab.firstChild.textContent,Number(tab.textContent.slice(tab.firstChild.textContent.length))===${cases}.querySelectorAll('.ds-sidebar-list-item').length])`), [['Cases', true]], `${width} px: the header reads Cases with the number of cases`);
      const closed = await evaluate(head(cases)) as Record<string, number | string>;
      await evaluate(`${cases}.querySelector('[aria-label="Search cases"]').click()`);
      await until(evaluate, `!!${cases}.querySelector('input[type=search]')`);
      assert.equal(await evaluate(`${cases}.querySelector('input[type=search]').getAttribute('aria-label')`), 'Search cases');
      await until(evaluate, spanned(`${cases}.querySelector('.ds-search-bar')`));
      // The two sidebars differ in width, so the lines compare by everything but their length; each spans its strip.
      const look = ({ width: _width, strip: _strip, ...rest }: Record<string, number | string | boolean>) => rest;
      assert.deepEqual(look(await evaluate(line(`${cases}.querySelector('.ds-search-bar')`)) as Record<string, number | string | boolean>), look(appsLine), `${width} px: Cases' open search draws the line Apps' does`);
      const open = await evaluate(head(cases)) as Record<string, number | string>;
      const { list: _apps, ...appsRow } = apps, { list: closedList, ...closedRow } = closed, { list: openList, ...openRow } = open;
      assert.deepEqual(closedRow, appsRow, `${width} px: with search closed the header is the Apps one`);
      assert.deepEqual(openRow, appsRow, `${width} px: with search open the header is the Apps one`);
      assert.equal(openList, closedList, `${width} px: opening search leaves the list where it was`);
    }
    await evaluate(`${cases}.querySelector('input[type=search]').focus()`);
    await send('Input.insertText', { text: 'no such case' });
    await until(evaluate, `${cases}.querySelector('.ds-sidebar-list')?.textContent.trim()==='No matching cases.'`);
  });
});

// The captain asked for the first Tests card to carry the title Run in the header Display and Prerequisites use, and for
// the Overlay and Tests dropdown to take the compact look of the Screenshots drawer's All platforms filter, centred with
// the run control.
test('the Run card heads like Prerequisites, and the Debug workspace dropdown is the Screenshots filter\'s compact one, centred with the run control', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const server = await panel(t);
  const heading = (card: string) => `(()=>{const card=${card},row=card.querySelector(':scope > .ds-card-heading'),c=card.getBoundingClientRect(),r=row.getBoundingClientRect(),title=getComputedStyle(row.querySelector('h2'));
    return {height:r.height,top:r.top-c.top,width:Math.round(r.width-c.width),line:getComputedStyle(row).borderBottomWidth,font:[title.fontSize,title.fontWeight,title.textTransform,title.letterSpacing].join(' ')};})()`;
  // How a closed dropdown is drawn: its box, text, padding, corners and chevron, read at rest. Closing the list turns the
  // chevron back and recolours the button over --ds-duration-fast, and a read inside that turn gets an in-between matrix,
  // so the read waits until the button and its ::after run no transition. A transition that a later style change
  // replaces rejects its finished, so the loop asks again rather than trusting one wait.
  const look = (button: string) => `(async()=>{const b=${button},turning=()=>b.getAnimations({subtree:true}).filter(a=>a instanceof CSSTransition&&a.effect.target===b);
    for(let running=turning();running.length;running=turning())await Promise.allSettled(running.map(a=>a.finished));
    const s=getComputedStyle(b),c=getComputedStyle(b,'::after');
    return {height:b.getBoundingClientRect().height,font:[s.fontSize,s.fontWeight].join(' '),padding:s.padding,radius:s.borderRadius,border:s.borderWidth,background:s.backgroundColor,chevron:[c.width,c.height,c.borderWidth,c.transform].join(' ')};})()`;
  const workspace = `document.querySelector('[aria-label="Debug workspace"]')`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 });
    await navigate(`${server.url}?visit=${++visits}`, `!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(evaluate, `document.querySelector('#activity-plugin-bundled-hand-recorder-recordings-center .dropdown-btn')?.textContent.trim()==='All platforms'`);
    const filter = await evaluate(look(`document.querySelector('#activity-plugin-bundled-hand-recorder-recordings-center .dropdown-btn')`));
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(testsPage(server), `!!document.querySelector('#debug-test-workspace .ds-card-stack > .card .ds-card-heading')`);
      const [run, prerequisites] = await evaluate(`[...document.querySelectorAll('#debug-test-workspace .ds-card-stack > .card')].slice(0,2).map(card=>card.querySelector(':scope > .ds-card-heading h2')?.textContent)`) as string[];
      assert.deepEqual([run, prerequisites], ['Run', 'Prerequisites'], `${width} px: the first card is Run, above Prerequisites`);
      const cards = `document.querySelectorAll('#debug-test-workspace .ds-card-stack > .card')`;
      assert.deepEqual(await evaluate(heading(`${cards}[0]`)), await evaluate(heading(`${cards}[1]`)), `${width} px: Run's header is drawn as Prerequisites' is`);
      assert.equal(await evaluate(`${cards}[0].querySelector('.card-collapse, [data-collapse]')`), null, 'no card on the page folds, so Run has no chevron');
      for (const mode of ['Tests', 'Overlay']) {
        assert.deepEqual(await evaluate(look(workspace)), filter, `${width} px, ${mode}: the dropdown is drawn as All platforms is`);
        const centres = await evaluate(`(()=>{const mid=e=>{const r=e.getBoundingClientRect();return r.top+r.height/2;};const control=[...document.querySelectorAll('header.ds-app-bar .ds-run-control')].find(e=>e.getClientRects().length);return {dropdown:mid(${workspace}),control:mid(control),wrapped:${workspace}.getBoundingClientRect().top>=control.getBoundingClientRect().bottom};})()`) as { dropdown: number; control: number; wrapped: boolean };
        // At 390 px the bar wraps and the dropdown takes its own line below the run control.
        if (!centres.wrapped) assert.ok(Math.abs(centres.dropdown - centres.control) <= 0.5, `${width} px, ${mode}: the dropdown is centred with the run control: ${JSON.stringify(centres)}`);
        else assert.equal(width, 390, `${width} px: only the narrow bar wraps`);
        if (mode === 'Tests') {
          await evaluate(`${workspace}.click()`);
          await until(evaluate, `[...document.querySelectorAll('.dropdown-list [role=option]')].some(o=>o.textContent.includes('Overlay'))`);
          await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.includes('Overlay')).click()`);
          await until(evaluate, `${workspace}.textContent.trim()==='Overlay'`);
          await evaluate(`document.activeElement?.blur()`);
        }
      }
    }
  });
});

// The requested compact checklist must stay put when the right-hand status changes.
test('Prerequisites has equal centered rows and even outer gaps at both supported widths', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  server.panel.headsetStatus = async () => ({ tools:true, quest:null, reason:'No Quest is connected over USB.', problem:false });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');` });
    for (const width of [390, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
      await navigate(testsPage(server), `document.querySelector('[aria-label="Before Play"] [data-headset-status]')?.textContent==='Disconnected'`);
      const geometry = await evaluate(`(() => {
        const list = document.querySelector('[aria-label="Before Play"]'), card = list.parentElement, rows = [...list.children];
        const r = e => e.getBoundingClientRect(), center = e => (r(e).top+r(e).bottom)/2;
        const read = () => ({ heights:rows.map(e => r(e).height), tops:rows.map(e => r(e).top),
          gaps:[r(rows[0]).top-r(card.querySelector('h2').parentElement).bottom,r(card).bottom-card.clientTop-r(rows.at(-1)).bottom],
          offsets:rows.flatMap(row=>[...row.children].map(child=>Math.abs(center(child)-center(row)))) });
        const status = list.querySelector('[data-headset-status]'), row = status.parentElement;
        const before = read(); status.remove(); const absent = read(); row.append(status);
        status.textContent = 'Asleep'; const changed = read();
        return { before, absent, changed, footer:!!card.querySelector(':scope > p') };
      })()`) as { before:{heights:number[];tops:number[];gaps:number[];offsets:number[]}; absent:{heights:number[];tops:number[]}; changed:{heights:number[];tops:number[]}; footer:boolean };
      const { before, absent, changed, footer } = geometry;
      assert.equal(footer,false,`${width}px: no footer after the checklist`);
      assert.equal(before.heights.length,4);
      assert.equal(new Set(before.heights).size,1,`${width}px row heights: ${before.heights}`);
      assert.ok(Math.abs(before.gaps[0]-before.gaps[1])<=1,`${width}px gaps: ${before.gaps}`);
      assert.ok(before.offsets.every(offset=>offset<=1),`${width}px center offsets: ${before.offsets}`);
      for (const state of [absent,changed]) {
        assert.deepEqual(state.heights,before.heights);
        assert.deepEqual(state.tops,before.tops);
      }
      t.diagnostic(`${width}px Prerequisites: rows ${before.heights.join(', ')}px; outside gaps ${before.gaps.join(', ')}px`);
    }
  });
});

// The Cases list can hide the selected test under its pinned group heading when the workspace returns.
test('Cases reveals the selected first and lower tests on entry without following manual scroll', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:900,mobile:false,deviceScaleFactor:1});
    const list = `document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list')`;
    const selected = `${list}.querySelector('[aria-current="true"]')`, fold = `${selected}.closest('section').querySelector('.ds-sidebar-list-fold')`;
    const visible = `(() => { const l=${list}, item=${selected}, r=item.getBoundingClientRect(), box=l.getBoundingClientRect(), group=item.closest('section').querySelector('h2').getBoundingClientRect();
      return r.height>0 && r.top>=Math.max(group.bottom,box.top)-1 && r.bottom<=box.top+l.clientHeight+1; })()`;
    await navigate(testsPage(server),`!!${list}`);
    for (const id of ['inputs','webxr-hands']) {
      await evaluate(`Array.from(${list}.querySelectorAll('button')).find(b=>b.querySelector('code')?.textContent===${JSON.stringify(id)}).click()`);
      await evaluate(`${fold}.click()`);
      await navigate(testsPage(server),`!!${selected}`);
      await until(evaluate,visible);
      assert.equal(await evaluate(`${selected}.querySelector('code').textContent`),id);
      assert.equal(await evaluate(`${fold}.getAttribute('aria-expanded')`),'true');
      const point = await evaluate(`(() => { const b=${list}.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}; })()`);
      await send('Input.dispatchMouseEvent',{ type:'mouseWheel', ...point, deltaX:0, deltaY:id==='inputs'?250:-250 });
      await until(evaluate,`!${visible}`);
      await evaluate(`window.dispatchEvent(new Event('debug-test-changed'))`);
      assert.equal(await evaluate(visible),false,'a panel refresh must not follow the selection after manual scroll');
    }
  });
});

// The Tests dividers use the Prerequisites row rhythm without cutting through a selected or hovered choice.
test('Tests shares Prerequisites row height and gaps and clears dividers beside highlights', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await panel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.protocol==='http:')localStorage.setItem('panel.selected','bundled:ui-kit');`});
    for (const width of [1440,390]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,mobile:false,deviceScaleFactor:1});
      await send('Input.dispatchMouseEvent',{ type:'mouseMoved',x:0,y:0 });
      await navigate(testsPage(server),`!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
      await evaluate(`[...document.querySelectorAll('.ds-sidebar-list-item')].find(e=>e.querySelector('code').textContent==='pointer-input').click()`);
      const selector = `document.querySelector('[aria-label="Test steps"]')`;
      const ready = `${selector}?.querySelector('button[aria-label="Live Pointer"]')`;
      await until(evaluate,`!!${ready}`);
      const layout = () => evaluate(`(() => {
        const box=e=>e.getBoundingClientRect(), tests=${selector}, needs=document.querySelector('[aria-label="Before Play"]');
        const read=(list,heading)=>{
          const rows=[...list.children], card=list.closest('.card'), style=getComputedStyle(card);
          return {heights:rows.map(row=>box(row).height), gaps:[box(rows[0]).top-box(heading).bottom,box(card).bottom-parseFloat(style.borderBottomWidth)-box(rows.at(-1)).bottom],
            lines:rows.map(row=>getComputedStyle(row).borderBottomColor), fits:box(list).left>=0&&box(list).right<=innerWidth};
        };
        return {tests:read(tests,tests.closest('.card').querySelector('[role=tablist]')), needs:read(needs,needs.parentElement.querySelector('.ds-card-heading'))};
      })()`) as Promise<{tests:{heights:number[];gaps:number[];lines:string[];fits:boolean};needs:{heights:number[];gaps:number[];lines:string[]}}>;
      const idle=await layout(), line=idle.needs.lines[0], clear=idle.needs.lines.at(-1);
      assert.deepEqual(idle.tests.lines,[clear,line,line,clear],'only ordinary adjacent rows have a divider');
      assert.ok(idle.tests.fits);
      assert.ok(idle.tests.heights.every(height=>height===idle.needs.heights[0]),JSON.stringify(idle));
      assert.deepEqual(idle.tests.gaps,idle.needs.gaps);
      await evaluate(`${ready}.click()`);
      const middle=await layout();
      assert.deepEqual(middle.tests.lines,[line,clear,clear,clear],'neither boundary of the selected middle step has a divider');
      assert.deepEqual(middle.tests.heights,idle.tests.heights);
      const point = await evaluate(`(() => {const e=${selector}.querySelector('button');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
      await until(evaluate,`${selector}.querySelector('button').matches(':hover')`);
      const hover=await layout();
      assert.deepEqual(hover.tests.lines,[clear,clear,clear,clear]);
      assert.deepEqual(hover.tests.heights,idle.tests.heights);
      t.diagnostic(`${width}px Tests: rows ${idle.tests.heights.join(', ')}px; outside gaps ${idle.tests.gaps.join(', ')}px`);
    }
  });
});
