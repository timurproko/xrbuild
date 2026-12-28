import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

test('Headset General offers Hands and Controllers, Hand ray off and Realistic models by default on Run and Build, and saves each change to the working copy', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'headset-inputs-browser' });
  const project = path.join(workspace, 'projects/Apps/headset-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Headset proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Headset proof</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, { dir: repo, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] }, run: HEADSET_DECLARATION }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const manifest = () => fs.readFile(path.join(project, 'app.json'), 'utf8').then(JSON.parse);
  const portable = () => fetch(`${server.url}api/projects/headset-proof/portable-run`).then(r => r.json());
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      const idle = (q: string) => `!!document.querySelector('${q}') && !document.querySelector('${q}').closest('label, .dropdown')?.hasAttribute('aria-busy')`;
      const pick = async (values: string[]) => {
        await evaluate(`(()=>{const input=document.querySelector('#component-settings [name="headsetInputs"]');input.value=${JSON.stringify(JSON.stringify(values))};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify([...(v.values.general?.inputs ?? ['hand','controller'])].sort())===${JSON.stringify(JSON.stringify([...values].sort()))})`);
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
      assert.equal(await evaluate(`!!document.querySelector('[data-headset-input], [name="headsetInputs"], [name="headsetControllerModels"]')`), false, 'the Desktop target has no headset inputs or controller models');
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      // Headset's inputs are General's: Hands and Controllers by default, Hand ray off, Realistic controller models.
      await until(`${idle('#component-settings [data-settings-key="general"] [name="headsetInputs"]')} && ${idle('#component-settings [data-headset-input="handRay"]')}`);
      const general = () => evaluate(`(()=>{const g=document.querySelector('#component-settings [data-settings-key="general"]'),models=g.querySelector('[name="headsetControllerModels"]');return {
        inputs:JSON.parse(g.querySelector('[name="headsetInputs"]').value), ray:g.querySelector('[data-headset-input="handRay"]')?.checked ?? null, models:models ? models.closest('.dropdown').querySelector('.dropdown-btn').textContent.trim() : null,
        top:['headsetInputs','headsetControllerModels'].filter(n=>document.querySelector('#settings [name="'+n+'"]')).concat(document.querySelector('#settings [data-headset-input]') ? ['handRay'] : [])};})()`);
      assert.deepEqual(await general(), { inputs: ['hand', 'controller'], ray: false, models: 'Realistic', top: [] });
      // The same General on Run; Build keeps its own Build-only fields in its top card.
      await evaluate(`document.querySelector('[data-surface="display"]').click()`);
      await until(`document.querySelector('[data-surface="display"]').getAttribute('aria-selected')==='true' && ${idle('#component-settings [name="headsetInputs"]')}`);
      assert.deepEqual(await general(), { inputs: ['hand', 'controller'], ray: false, models: 'Realistic', top: [] }, 'Run shows the same General');
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true' && ${idle('#component-settings [name="headsetInputs"]')}`);
      // Hand ray: saved as true in the working copy, never in app.json.
      await evaluate(`document.querySelector('#component-settings [data-headset-input="handRay"]').click()`);
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values).includes('"handRay":true'))`);
      // Controller models: Off, through its dropdown.
      const models = `document.querySelector('#component-settings [name="headsetControllerModels"]')?.closest('.dropdown').querySelector('.dropdown-btn')`;
      await until(`!!${models} && !${models}.closest('.dropdown').hasAttribute('aria-busy') && !${models}.disabled`);
      await evaluate(`${models}.click()`);
      await until(`!![...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === 'Off')`);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === 'Off').click()`);
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values).includes('"controllerModels":"off"'))`);
      // Without Hands, Hand ray hides and keeps its saved value; without Controllers, so do the models.
      await pick(['controller']);
      await until(`!document.querySelector('#component-settings [data-headset-input="handRay"]')`);
      await pick(['hand']);
      await until(`!document.querySelector('#component-settings [name="headsetControllerModels"]') && ${idle('#component-settings [data-headset-input="handRay"]')}`);
      assert.equal(await evaluate(`document.querySelector('#component-settings [data-headset-input="handRay"]').checked`), true, 'the hidden Hand ray kept its saved value');
      await pick(['hand', 'controller']);
      await until(`!!${models} && ${models}.textContent.trim() === 'Off'`);
      // Run and platform previews also emit run-settings-shown. Deliver them before Build's own saved view.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
        const fetchFromPanel = window.fetch.bind(window);
        const buildView = new Promise(resolve => { window.releaseHeadsetBuildView = resolve; });
        window.fetch = async (...args) => {
          const response = await fetchFromPanel(...args);
          if (new URL(args[0], location.href).pathname === '/api/projects/headset-proof/portable-run/build') {
            window.headsetBuildViewHeld = true;
            await buildView;
          }
          return response;
        };
        document.addEventListener('run-settings-shown', event => {
          if (event.detail.id === 'headset-proof') window.headsetRunSettingsShown = true;
        });
      }` });
      await navigate(server.url, `document.querySelector('[data-surface="build"]')?.getAttribute('aria-selected') === 'true' &&
        window.headsetRunSettingsShown && window.headsetBuildViewHeld && !!${models} &&
        !!document.querySelector('#component-settings [data-headset-input="handRay"]')`);
      t.diagnostic(`Before Build's saved view: ${JSON.stringify(await general())}`);
      await evaluate(`window.releaseHeadsetBuildView()`);
      await until(`document.querySelector('#component-settings [data-headset-input="handRay"]')?.checked && ${models}?.textContent.trim() === 'Off'`);
      const restored = await general();
      assert.deepEqual(restored, { inputs: ['hand', 'controller'], ray: true, models: 'Off', top: [] }, 'the choices survive a reload');
      t.diagnostic(`After Build's saved view: ${JSON.stringify(restored)}`);
      assert.equal(Object.hasOwn(await manifest(), 'headset'), false, 'Headset inputs are Run settings, not app.json fields');
      assert.equal((await portable()).platform, 'headset');
    });
  } finally { await server.close(); }
});
