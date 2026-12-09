import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Settings > Controllers: headset apps only, a built-in is read-only until duplicated, edits save to the schema and survive a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'controller-mapping-browser-'));
  const app = async (folder: string, manifest: object) => {
    const dir = path.join(workspace, 'projects/Apps', folder);
    await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'], ...manifest }));
    await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>proof</title>');
    return dir;
  };
  const headset = await app('headset-proof', { name: 'Headset proof', target: 'webxr', platform: 'headset',
    controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' }] });
  await app('desktop-proof', { name: 'Desktop proof' });
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, { dir: repo, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] } }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const manifest = () => fs.readFile(path.join(headset, 'app.json'), 'utf8').then(JSON.parse);
  const storeFile = path.join(workspace, 'config/controllers/mappings.json');
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      const section = `document.querySelector('[data-controller-settings]')`;
      const open = async (id: string) => {
        await until(`!!document.querySelector('button.proj[data-id="${id}"]')`);
        await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
        await until(`document.querySelector('button.proj[data-id="${id}"]').getAttribute('aria-current')==='true' && !!document.querySelector('.component-settings-card')`);
      };
      const showControllers = `(()=>{const tab=[...document.querySelectorAll('.settings-section-tabs [role=tab]')].find(t=>t.dataset.tab==='controllers');if(tab&&!document.querySelector('.settings-section-tabs').hidden)tab.click();return !!${section}?.querySelector('.xrb-controller-map');})()`;
      const choose = async (slot: string, label: string) => {
        await evaluate(`${section}.querySelector('[data-slot="${slot}"] .dropdown-btn').click()`);
        await until(`!!document.querySelector('.dropdown-list')`);
        await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim().startsWith('${label}')).click()`);
      };
      await navigate(server.url, `!!document.querySelector('button.proj')`);
      await open('desktop-proof');
      await sleep(500);
      assert.equal(await evaluate(`!!${section}`), false, 'a host app has no Controllers section');

      await open('headset-proof');
      await until(showControllers);
      assert.equal(await evaluate(`${section}.querySelector('.controller-schema-select .dropdown-btn').textContent.trim()`).then(t => t.startsWith('Default')), true);
      assert.equal(await evaluate(`[...${section}.querySelectorAll('.xrb-controller-menu .dropdown-btn')].every(b=>b.disabled)`), true, 'a built-in is read-only');
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.system"]').textContent.includes('Reserved by the system')`), true);
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.system"] .dropdown')`), null, 'the system button has no menu');

      // Duplicate makes an editable copy and selects it for this app.
      await evaluate(`${section}.querySelector('[data-controller-duplicate]').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>/^c-/.test(d.projects.find(p=>p.id==='headset-proof')?.manifest.controllerMapping ?? ''))`);
      const id = (await manifest()).controllerMapping;
      await until(`${showControllers} && ${section}.querySelector('.controller-schema-select .dropdown-btn').textContent.includes('Default copy')`);
      await until(`[...${section}.querySelectorAll('.xrb-controller-menu .dropdown-btn')].every(b=>!b.disabled)`);
      assert.match(await evaluate(`${section}.querySelector('.xrb-help').textContent`), /Used by 1 app/);

      // Menus list only the choices that fit, with this app's own actions.
      await evaluate(`${section}.querySelector('[data-slot="right.face-lower"] .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`), ['Press / drag', 'Grab', 'Step value up', 'Step value down', 'Recenter panel', 'Fire', 'None']);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Fire').click()`);
      for (let i = 0; i < 50; i++) { const s = JSON.parse(await fs.readFile(storeFile, 'utf8').catch(() => '{"schemas":[]}')); if (s.schemas[0]?.bindings.right['button-a'] === 'fire') break; await sleep(100); }
      assert.equal(JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas[0].bindings.right['button-a'], 'fire');
      await evaluate(`${section}.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`), ['Step value', 'Panel nearer / farther', 'Zoom', 'None']);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Zoom').click()`);
      for (let i = 0; i < 50; i++) { const s = JSON.parse(await fs.readFile(storeFile, 'utf8')); if (s.schemas[0].bindings.right['thumbstick-y'] === 'zoom') break; await sleep(100); }
      assert.deepEqual(JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas[0].bindings.right, { trigger: 'press', squeeze: 'grab', 'thumbstick-right': 'step-up', 'thumbstick-left': 'step-down', 'button-a': 'fire', 'thumbstick-y': 'zoom' });

      // A reload shows what was saved.
      await navigate(server.url, `!!document.querySelector('button.proj')`);
      await open('headset-proof');
      await until(showControllers);
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.face-lower"] .dropdown-btn').textContent.trim()`), 'Fire');
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').textContent.trim()`), 'Zoom');

      // An action the app does not declare is kept and marked.
      const store = JSON.parse(await fs.readFile(storeFile, 'utf8'));
      const answer = await evaluate(`fetch('/api/controllers/mappings/${id}/bindings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({revision:${JSON.stringify((await (await fetch(`${server.url}api/controllers/mappings`)).json()).revision)},bindings:${JSON.stringify({ ...store.schemas[0].bindings, right: { ...store.schemas[0].bindings.right, trigger: 'jump' } })}})}).then(r=>r.status)`);
      assert.equal(answer, 200);
      await until(`${section}?.querySelector('[data-slot="right.trigger"] .dropdown-btn')?.textContent.includes('Not declared by this app')`);

      // Regression: the change event for this page's own save can arrive before that save's answer. The section must not
      // redraw then, or a menu opened meanwhile vanishes and the next choice is lost. Hold the save's answer and the
      // schemas read the event starts, open the next menu, let the real event arrive, then release both.
      await evaluate(`(()=>{window.__seen=0;window.__events=new EventSource('/api/events');window.__events.addEventListener('controller-mappings-changed',()=>window.__seen++);
        window.__held=[];window.__hold=true;const real=window.fetch;
        window.fetch=async(url,init)=>{const r=await real(url,init);const u=String(url),m=(init?.method??'GET').toUpperCase();
          if(window.__hold&&((m==='PUT'&&u.includes('/bindings'))||(m==='GET'&&u.endsWith('/api/controllers/mappings'))))await new Promise(res=>window.__held.push(res));return r;};return true;})()`);
      await until(`window.__events.readyState===1`);
      await choose('left.face-lower', 'Grab');
      await until(`window.__seen>=1 && window.__held.length>=1`);
      await evaluate(`${section}.querySelector('[data-slot="right.squeeze"] .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      await sleep(300);
      await evaluate(`window.__hold=false;window.__held.splice(0).forEach(r=>r());true`);
      await sleep(500);
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.squeeze"] .dropdown-btn')?.getAttribute('aria-expanded')`), 'true', 'the menu opened during the save stays open');
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Step value up').click()`);
      for (let i = 0; i < 50; i++) { const b = JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas[0].bindings; if (b.left['button-x'] === 'grab' && b.right.squeeze === 'step-up') break; await sleep(100); }
      const both = JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas[0].bindings;
      assert.deepEqual([both.left['button-x'], both.right.squeeze], ['grab', 'step-up'], 'both choices are saved');
      await evaluate(`window.__events.close();true`);

      // Back to a built-in through the Schema field.
      await evaluate(`${section}.querySelector('.controller-schema-select .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim().startsWith('Trigger only')).click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.controllerMapping==='trigger-only')`);
      assert.equal((await manifest()).controllerMapping, 'trigger-only');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
