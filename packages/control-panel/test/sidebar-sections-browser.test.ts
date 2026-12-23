import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import type { Layout } from '../src/layout.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Control-panel spec: named project sections remain usable when empty.
test('sidebar combines origins and keeps saved empty sections available for rename and drop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-sections' });
  const core = path.join(workspace, 'core');
  const project = async (root: string, rel: string) => {
    const dir = path.join(root, 'projects', rel);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: path.basename(rel), kind: 'app', entry: 'dist' }));
  };
  await project(workspace, 'Demos/user');
  await project(workspace, 'tools/tool');
  await project(workspace, 'Unsorted/loose');
  await project(path.join(core, 'embedded'), 'demos/sample');
  await project(path.join(core, 'embedded'), 'unsorted/test');
  await fs.mkdir(path.join(workspace, 'projects/empty'));
  const layoutFile = path.join(workspace, 'xrb-panel.json');
  await fs.writeFile(layoutFile, JSON.stringify({ sections: [
    { name: 'Demos', items: ['bundled:sample', 'user'] }, { name: 'empty', items: [] }, { name: 'tools', items: ['tool'] },
  ] }));
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  const layoutResponses = new EventEmitter();
  panel.server.on('request', (request, response) => {
    if (request.method === 'PUT' && request.url === '/api/layout') {
      response.once('finish', () => layoutResponses.emit('finished', response.statusCode));
    }
  });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const persistedLayout = async (): Promise<Layout> => JSON.parse(await fs.readFile(layoutFile, 'utf8'));
  const save = async (label: string, action: () => Promise<unknown>) => {
    // The optimistic sidebar is not a save acknowledgement. Polling project discovery here can open directories during the Windows rename.
    const [[status]] = await Promise.all([
      once(layoutResponses, 'finished', { signal: AbortSignal.any([t.signal, AbortSignal.timeout(5000)]) }),
      action(),
    ]);
    assert.equal(status, 200, `${label}: PUT /api/layout must succeed`);
    return persistedLayout();
  };
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    const groups = (): Promise<Array<{ name: string; index: number; items: string[] }>> => evaluate(
      `[...document.querySelectorAll('#projects .sec')].map(s=>({name:s.querySelector('.sec-name').textContent,index:Number(s.dataset.sec),items:[...s.querySelectorAll('.proj')].map(p=>p.dataset.id)}))`);
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length===5`);
    assert.deepEqual(await groups(), [
      { name: 'Demos', index: 0, items: ['bundled:sample', 'user'] },
      { name: 'empty', index: 1, items: [] },
      { name: 'tools', index: 2, items: ['tool'] },
      { name: 'Unsorted', index: -1, items: ['bundled:test', 'loose'] },
    ]);
    const menu = (index: number, action: string) => evaluate(`document.querySelector('.sec[data-sec="${index}"] .sec-head').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));document.querySelector('#sec-menu [data-act="${action}"]').click()`);
    const create = async (name: string) => {
      await menu(0, 'new');
      await until(`document.querySelector('#ask').open`);
      await evaluate(`document.querySelector('#ask-input').value='${name}';document.querySelector('#ask-ok').click()`);
      await until(`!document.querySelector('#ask').open`);
    };
    const heading = (index: number) => `document.querySelector('#projects .sec[data-sec="${index}"] .sec-head')`;
    // Check hover before the reorder: the post-save reload can replace an optimistically rendered heading.
    const point = await evaluate(`(() => {
      const { x, y, width, height } = ${heading(0)}.querySelector('.sec-name').getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await until(`document.getElementById(${heading(0)}.getAttribute('aria-describedby'))?.matches('[role="tooltip"]:popover-open') &&
      document.getElementById(${heading(0)}.getAttribute('aria-describedby')).textContent === 'Double-click to rename'`);
    const edit = async (index: number, name: string, action: 'apply' | 'cancel' | 'Enter' | 'Escape') => {
      await evaluate(`${heading(index)}.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
      const input = `document.querySelector('#projects [data-name-input]')`;
      assert.equal(await evaluate(`!!${input} && !${heading(index)}.matches('[data-tooltip],[aria-describedby]') &&
        !document.querySelector('[role="tooltip"]:popover-open')`), true, 'the inline editor opens without the rename hint');
      await evaluate(`${input}.value='${name}'`);
      if (action === 'apply' || action === 'cancel') await evaluate(`document.querySelector('#projects [data-name-${action}]').click()`);
      else await evaluate(`${input}.dispatchEvent(new KeyboardEvent('keydown',{key:'${action}',bubbles:true}))`);
      await until(`!${input}`);
    };
    for (const action of ['cancel', 'Escape'] as const) {
      await edit(0, 'discard', action);
      assert.equal((await groups())[0].name, 'Demos');
    }
    // Moving up crosses just one section, including when that section is empty.
    const reordered = await save('move tools above empty', () => menu(2, 'up'));
    assert.deepEqual(reordered.sections.map(s => s.name), ['demos', 'tools', 'empty']);
    await navigate(panel.url, `(${heading(1)})?.textContent === 'tools'`);
    const renamed = await save('rename demos with Enter', () => edit(0, 'samples', 'Enter'));
    assert.deepEqual(renamed.sections[0], { name: 'samples', items: ['bundled:sample', 'user'] });
    const created = await save('create vacant', () => create('vacant'));
    await until(`document.querySelector('.sec[data-sec="3"] .empty-note')?.textContent==='Drag projects here.'`);
    assert.deepEqual(created.sections[3], { name: 'vacant', items: [] });
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length===5`);
    assert.deepEqual((await groups()).map(s => s.name), ['samples', 'tools', 'empty', 'vacant', 'Unsorted']);
    await create('VaCaNt');
    assert.equal(await evaluate('document.activeElement.dataset.sec'), '3');
    assert.deepEqual(await persistedLayout(), created);
    const destination = await save('rename vacant with Apply', () => edit(3, 'destination', 'apply'));
    assert.deepEqual(destination.sections[3], { name: 'destination', items: [] });
    // Drop on the hint itself, then move the app back into a populated section.
    for (const index of [3, 0]) {
      const dropped = await save(`drop loose into section ${index}`, () => evaluate(`{
        const p = document.querySelector('.proj[data-id="loose"]');
        const target = document.querySelector('.sec[data-sec="${index}"] ${index ? '.empty-note' : '.sec-head'}');
        const data = new DataTransfer();
        p.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
        p.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: data }));
      }`));
      await until(`document.querySelector('.sec[data-sec="${index}"] .proj[data-id="loose"]')!==null`);
      assert.deepEqual(dropped.sections[index].items, index ? ['loose'] : ['bundled:sample', 'user', 'loose']);
      const { name, items } = dropped.sections[index];
      t.diagnostic(`Saved section ${name}: ${items.join(', ')}`);
    }
    assert.equal(await evaluate(`(async()=>{const r=await fetch('/api/projects/bundled%3Atest/archive',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});return r.status})()`), 200);
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length===4`);
    assert.deepEqual((await groups()).map(s => s.name), ['samples', 'tools', 'empty'], 'no Unsorted heading when only named sections remain');
    for (const id of ['tool', 'bundled:sample', 'user', 'loose']) {
      assert.equal(await evaluate(`(async()=>{const r=await fetch('/api/projects/${encodeURIComponent(id)}/archive',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});return r.status})()`), 200);
    }
    await navigate(panel.url, `document.querySelector('[data-view="archive"] .xrb-tab-count')?.textContent==='5'`);
    await evaluate(`document.querySelector('[data-view="projects"]').click()`);
    assert.deepEqual(await groups(), [{ name: 'empty', index: 0, items: [] }], 'only the deliberately empty section remains');
    assert.equal(await evaluate(`!!document.querySelector('#new-project')`), true);
    assert.equal(await evaluate(`(async()=>{const r=await fetch('/api/projects/bundled%3Aarchive%2Ftest/unarchive',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});return r.status})()`), 200);
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length===1`);
    assert.deepEqual((await groups()).map(s => [s.name, s.items]), [['empty', []], ['Unsorted', ['bundled:test']]]);
    assert.deepEqual((await persistedLayout()).sections, [{ name: 'empty', items: [] }]);
  });
});
