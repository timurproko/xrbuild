import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('the headset Build tab offers Hands and Controllers checked, Hand ray unchecked and Realistic controller models by default, and saves each change', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'headset-inputs-browser-'));
  const project = path.join(workspace, 'projects/Apps/headset-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Headset proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Headset proof</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, { dir: repo, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] } }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const manifest = () => fs.readFile(path.join(project, 'app.json'), 'utf8').then(JSON.parse);
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
      assert.equal(await evaluate(`!!document.querySelector('[data-headset-input], [data-headset-models]')`), false, 'the Desktop target has no headset inputs or controller models');
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await until(`!!document.querySelector('#act-headset-hands') && !!document.querySelector('#act-headset-controllers')`);
      assert.equal(await evaluate(`document.querySelector('#act-headset-hands').checked && document.querySelector('#act-headset-controllers').checked`), true);
      await until(`!document.querySelector('[data-headset-input]')?.closest('label')?.hasAttribute('aria-busy')`);
      await evaluate(`document.querySelector('#act-headset-controllers').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.headset?.controllers === false)`);
      assert.deepEqual((await manifest()).headset, { controllers: false });
      await until(`!document.querySelector('#act-headset-controllers')?.closest('label')?.hasAttribute('aria-busy') && !document.querySelector('#act-headset-controllers').checked`);
      await navigate(server.url, `!!document.querySelector('#act-headset-controllers')`);
      assert.equal(await evaluate(`document.querySelector('#act-headset-controllers').checked`), false, 'the choice survives a reload');
      assert.equal(await evaluate(`document.querySelector('#act-headset-hands').checked`), true);
      await evaluate(`document.querySelector('#act-headset-controllers').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>!Object.hasOwn(d.projects.find(p=>p.id==='headset-proof').manifest, 'headset'))`);
      // The hand ray: unchecked by default, saved as true, and unavailable while Hands is unchecked.
      await until(`!!document.querySelector('#act-headset-handRay') && !document.querySelector('#act-headset-handRay').closest('label').hasAttribute('aria-busy')`);
      assert.equal(await evaluate(`document.querySelector('#act-headset-handRay').checked || document.querySelector('#act-headset-handRay').disabled`), false);
      await evaluate(`document.querySelector('#act-headset-handRay').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.headset?.handRay === true)`);
      assert.deepEqual((await manifest()).headset, { handRay: true });
      await until(`!document.querySelector('#act-headset-hands')?.closest('label')?.hasAttribute('aria-busy') && document.querySelector('#act-headset-handRay').checked`);
      await evaluate(`document.querySelector('#act-headset-hands').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.headset?.hands === false)`);
      await until(`!!document.querySelector('#act-headset-handRay')?.disabled`);
      // Controller models: Realistic by default, stored only when changed, unavailable while Controllers is unchecked.
      const models = `document.querySelector('.headset-controller-models .dropdown-btn')`;
      await until(`!!${models} && !${models}.hasAttribute('aria-busy') && !${models}.disabled`);
      assert.equal(await evaluate(`${models}.textContent.trim()`), 'Realistic');
      await evaluate(`${models}.click()`);
      await until(`!![...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === 'Off')`);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === 'Off').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.headset?.controllerModels === 'off')`);
      assert.deepEqual((await manifest()).headset, { handRay: true, hands: false, controllerModels: 'off' });
      await until(`!!${models} && !${models}.hasAttribute('aria-busy') && ${models}.textContent.trim() === 'Off'`);
      await evaluate(`document.querySelector('#act-headset-controllers').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.headset?.controllers === false)`);
      await until(`!!${models}?.disabled && !document.querySelector('#act-headset-controllers').closest('label').hasAttribute('aria-busy')`);
      await evaluate(`document.querySelector('#act-headset-controllers').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.headset?.controllers === undefined)`);
      await until(`!!${models} && !${models}.disabled && !${models}.hasAttribute('aria-busy') && !document.querySelector('#act-headset-controllers').closest('label').hasAttribute('aria-busy')`);
      await evaluate(`${models}.click()`);
      await until(`!![...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === 'Realistic')`);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === 'Realistic').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>!Object.hasOwn(d.projects.find(p=>p.id==='headset-proof')?.manifest.headset ?? {}, 'controllerModels'))`);
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
