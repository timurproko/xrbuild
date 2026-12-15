import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('left list sidebars share Apps geometry without sharing selection or search state', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-lists' }), repo = path.join(workspace, 'core');
  const write = async (root: string, file: string, value: object) => {
    const out = path.join(root, file);
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, JSON.stringify(value));
  };
  for (const [group, id, name] of [['apps', 'alpha', 'Alpha'], ['apps', 'beta', 'Beta'], ['tools', 'shape', 'Shape'], ['archive', 'old', 'Old sample']]) {
    await write(workspace, `projects/${group}/${id}/app.json`, { name, kind: 'app', entry: 'dist' });
  }
  await fs.mkdir(path.join(workspace, 'projects/vacant'));
  await write(workspace, 'xrb-panel.json', { sections: [
    { name: 'apps', items: ['alpha', 'beta'] }, { name: 'tools', items: ['shape'] }, { name: 'vacant', items: [] },
  ] });
  for (const [root, id, title] of [[path.join(repo, 'embedded'), 'preview', 'Preview'], [path.join(repo, 'embedded'), 'tester', 'Tester'], [workspace, 'tracker', 'Tracker']]) {
    await write(root, `plugins/${id}/xrb-plugin.json`, { title, type: 'input', version: '0.1.0', settings: [{ key: 'active', label: 'Active', type: 'boolean', default: false }] });
  }
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  onTeardown(t, () => panel.close());
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const until = async (condition: string) => {
      for (let n = 0; n < 100; n++) { if (await evaluate(condition)) return; await sleep(30); }
      assert.fail(condition);
    };
    const measure = (selector: string) => evaluate(`(() => {
      const nav = document.querySelector('${selector}'), list = nav.querySelector(':scope > .xrb-sidebar-list');
      const box = e => e.getBoundingClientRect(), round = Math.round;
      const shell = box(nav), style = getComputedStyle(nav), border = edge => parseFloat(style['border'+edge+'Width']);
      const sections = [...list.querySelectorAll('.xrb-sidebar-list-section')];
      const [a, b] = sections, label = a?.querySelector('.xrb-sidebar-list-label'), text = label?.firstElementChild;
      const items = [...(a ?? list).querySelectorAll('.xrb-sidebar-list-item')], [first, second] = items;
      const footer = list.querySelector('.xrb-add-action'), last = list.lastElementChild;
      const start = list.previousElementSibling ? box(list.previousElementSibling).bottom : shell.top + border('Top');
      return { top: round(box(list.firstElementChild).top-start), bottom: round(shell.bottom-border('Bottom')-box(last).bottom),
        left: round(box(first).left-shell.left-border('Left')), right: round(shell.right-border('Right')-box(first).right),
        labelInset: text ? round(box(text).left-box(first).left) : null,
        labelGap: label ? round(box(first).top-box(text).bottom) : null,
        itemGap: second ? round(box(second).top-box(first).bottom) : null,
        groupGap: b ? round(box(b).top-box(a).bottom) : null,
        addGap: footer ? round(box(footer).top-box(footer.previousElementSibling).bottom) : null,
        emptyWidth: a ? round(box(list.querySelector('.xrb-sidebar-list-empty') ?? first).width-box(first).width) : 0 };
    })()`);
    const grouped = { top: 18, bottom: 18, left: 18, right: 18, labelInset: 12, labelGap: 8, itemGap: 8, groupGap: 24, addGap: null, emptyWidth: 0 };
    await navigate(panel.url, `!!document.querySelector('#new-project')`);
    assert.deepEqual(await measure('#projects'), { ...grouped, addGap: 16 });
    const projectRow = `document.querySelector('#projects [data-id="beta"]')`;
    assert.equal(await evaluate(`${projectRow}.draggable`), true, 'active projects are draggable');
    assert.equal(await evaluate(`${projectRow}.classList.contains('xrb-focus-inset')`), true, 'project cards receive the shared focus style');
    await evaluate(`document.querySelector('[data-view="archive"]').click()`);
    await until(`!document.querySelector('#projects[data-xrb-height-animating]')`);
    assert.deepEqual(await measure('#projects'), { ...grouped, labelInset: null, labelGap: null, itemGap: null, groupGap: null });
    await evaluate(`document.querySelector('#search-open').click()`);
    const search = (value: string) => evaluate(`{const input=document.querySelector('.xrb-search-input');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await search('no such project');
    assert.equal(await evaluate(`document.querySelector('#projects .xrb-sidebar-list-empty').textContent`), 'Nothing matches.');
    await search('beta');
    assert.equal(await evaluate(`${projectRow}.draggable`), false, 'search results are not draggable');
    await evaluate(`document.querySelector('.xrb-search-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
    assert.equal(await evaluate(`${projectRow}.getAttribute('aria-current')`), 'true');
    await evaluate(`document.querySelector('.xrb-search-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`);
    assert.equal(await evaluate(`document.querySelector('[data-view="projects"]').getAttribute('aria-selected')`), 'true');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 330, deviceScaleFactor: 1, mobile: false });
    await until(`{const list=document.querySelector('#projects .xrb-sidebar-list');list.scrollHeight>list.clientHeight}`);
    assert.equal(await evaluate(`{const list=document.querySelector('#projects .xrb-sidebar-list');list.scrollTop=25;const label=list.querySelector('h2');list.scrollTop===25&&label.getBoundingClientRect().top===list.getBoundingClientRect().top}`), true, 'the bounded list scrolls and pins the section heading');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${panel.url}plugins/`, `document.querySelectorAll('#plugin-nav [data-plugin]').length===3`);
    assert.deepEqual(await measure('#plugin-nav'), grouped);
    await evaluate(`document.querySelector('#plugin-nav [data-plugin="bundled:tester"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#plugin-nav [aria-current="true"]').dataset.plugin`), 'bundled:tester');
    await navigate(`${panel.url}settings/`, `!!document.querySelector('#settings-nav [data-settings-filter="all"]')`);
    assert.deepEqual(await measure('#settings-nav'), grouped);
    await evaluate(`document.querySelector('#settings-nav [data-settings-filter="bundled:tester"]').click()`);
    assert.equal(await evaluate(`new URLSearchParams(location.search).get('module')`), 'bundled:tester');
    await navigate(`${panel.url}design?case=dialogs&state=confirmation`, `!!document.querySelector('#states [data-state="confirmation"]')`);
    assert.deepEqual(await measure('#states'), grouped);
    await evaluate(`document.querySelector('#states [data-state="message"]').click()`);
    await until(`document.querySelector('#states [data-state="message"]').getAttribute('aria-pressed')==='true' && new URLSearchParams(location.search).get('state')==='message'`);
  });
});
