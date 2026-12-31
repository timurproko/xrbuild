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

test('Headset General offers Hands and Controllers, and Pointer the drawn controller with its ray and no hand ray, by default on Run and Build, and saves each change to the working copy', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
      assert.equal(await evaluate(`!!document.querySelector('[name="headsetInputs"], [name="pointerController"], [name="pointerMode"]')`), false, 'the Desktop target has no headset inputs or pointers');
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      // Input is General's; the Controller switch and Ray pointer's Mode are the Pointer section's: Hands and Controllers by
      // default, the controller drawn, and only Controllers in the Mode, so no hand ray.
      await until(`${idle('#component-settings [data-settings-key="general"] [name="headsetInputs"]')} && ${idle('#component-settings [name="pointerMode"]')}`);
      const general = () => evaluate(`(()=>{const g=document.querySelector('#component-settings [data-settings-key="general"]'),pointer=document.querySelector('#component-settings [data-settings-key="pointer"]'),ray=pointer?.querySelector('[name="pointerMode"]');return {
        inputs:JSON.parse(g.querySelector('[name="headsetInputs"]').value), ray:ray ? JSON.parse(ray.value) : null, controller:pointer?.querySelector('[name="pointerController"]')?.checked ?? null,
        top:['headsetInputs','pointerMode','pointerController'].filter(n=>document.querySelector('#settings [name="'+n+'"]'))};})()`);
      assert.deepEqual(await general(), { inputs: ['hand', 'controller'], ray: ['controller'], controller: true, top: [] });
      // The same General on Run; Build keeps its own Build-only fields in its top card.
      await evaluate(`document.querySelector('[data-surface="display"]').click()`);
      await until(`document.querySelector('[data-surface="display"]').getAttribute('aria-selected')==='true' && ${idle('#component-settings [name="headsetInputs"]')}`);
      assert.deepEqual(await general(), { inputs: ['hand', 'controller'], ray: ['controller'], controller: true, top: [] }, 'Run shows the same General and Pointer section');
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true' && ${idle('#component-settings [name="headsetInputs"]')}`);
      // Hands in Ray pointer's Mode, through its list: the hand ray, saved as true in the working copy, never in app.json.
      const rayMode = `document.querySelector('#component-settings [name="pointerMode"]')?.closest('.dropdown').querySelector('.dropdown-btn')`;
      const option = (label: string) => `[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === ${JSON.stringify(label)} && o.getClientRects().length)`;
      const toggle = async (label: string) => {
        await until(`!!${rayMode} && !${rayMode}.closest('.dropdown').hasAttribute('aria-busy') && !${rayMode}.disabled`);
        await evaluate(`${rayMode}.click()`);
        await until(`!!${option(label)}`);
        await evaluate(`${option(label)}.click()`);
        await evaluate(`${rayMode}.getAttribute('aria-expanded') === 'true' && ${rayMode}.click()`);
      };
      await toggle('Hands');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values).includes('"handRay":true'))`);
      // Controller off, then Controllers out of the Mode: neither the controller nor its ray, saved as Controller models Off.
      const controller = `document.querySelector('#component-settings [name="pointerController"]')`;
      await until(`${idle('#component-settings [name="pointerController"]')} && !${controller}.disabled`);
      await evaluate(`${controller}.click()`);
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values).includes('"controllerModels":"simple"'))`);
      await toggle('Controllers');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>JSON.stringify(v.values).includes('"controllerModels":"off"') && JSON.stringify(v.values).includes('"handRay":true'))`);
      // Output: MR by default and never saved; VR is saved, and picking MR again removes it.
      const mode = `document.querySelector('#component-settings [name="headsetMode"]')?.closest('.dropdown').querySelector('.dropdown-btn')`;
      const choose = async (label: string) => {
        await until(`!!${mode} && !${mode}.closest('.dropdown').hasAttribute('aria-busy') && !${mode}.disabled`);
        await evaluate(`${mode}.click()`);
        await until(`!![...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === ${JSON.stringify(label)})`);
        await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === ${JSON.stringify(label)}).click()`);
      };
      const stored = () => fetch(`${server.url}api/projects/headset-proof/portable-run`).then(r => r.json()).then(v => v.values.general ?? {});
      assert.equal(await evaluate(`${mode}.textContent.trim()`), 'MR', 'MR is the default');
      assert.equal(Object.hasOwn(await stored(), 'mode'), false, 'the default is not saved');
      await choose('VR');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>v.values.general?.mode==='vr')`);
      await choose('MR');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>!('mode' in (v.values.general ?? {})))`);
      await choose('VR');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>v.values.general?.mode==='vr')`);
      // Without Hands, Ray pointer's Mode no longer offers Hands and the hand ray keeps its saved value; without Controllers,
      // the Controller switch hides and the Mode no longer offers Controllers.
      const offered = `document.querySelector('#component-settings [name="pointerMode"]')?.closest('.dropdown').dataset.options`;
      await pick(['controller']);
      await until(`${offered} === 'controller'`);
      await pick(['hand']);
      await until(`!${controller} && ${offered} === 'hand' && ${idle('#component-settings [name="pointerMode"]')}`);
      assert.equal(await evaluate(`${rayMode}.textContent.trim()`), 'Hands', 'the hand ray kept its saved value');
      await pick(['hand', 'controller']);
      await until(`!!${controller} && !${controller}.checked && ${rayMode}.textContent.trim() === 'Hands'`);
      // The reload waits for both stores before revealing the page. Release Build from inside the new document,
      // after a Run or preview update emits the same event, so the test cannot mistake that update for Build's own read.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
        const fetchFromPanel = window.fetch.bind(window);
        const earlierUpdate = new Promise(resolve => {
          document.addEventListener('run-settings-shown', event => {
            if (event.detail.id === 'headset-proof') resolve();
          });
        });
        window.fetch = async (...args) => {
          const response = await fetchFromPanel(...args);
          if (new URL(args[0], location.href).pathname === '/api/projects/headset-proof/portable-run/build') {
            await earlierUpdate;
            window.headsetBuildReplyReleased = true;
          }
          return response;
        };
      }` });
      await navigate(server.url, `window.headsetBuildReplyReleased && !!document.querySelector('[data-surface="build"]')`);
      await evaluate(`{ const build = document.querySelector('[data-surface="build"]'); if (build.getAttribute('aria-selected') !== 'true') build.click(); }`);
      await until(`${rayMode}?.textContent.trim() === 'Hands' && ${controller}?.checked === false`);
      const restored = await general();
      assert.deepEqual(restored, { inputs: ['hand', 'controller'], ray: ['hand'], controller: false, top: [] }, 'the choices survive a reload');
      t.diagnostic(`After Build's saved view: ${JSON.stringify(restored)}`);
      assert.equal(await evaluate(`${mode}.textContent.trim()`), 'VR', 'the Output survives a reload');
      // Before an immersive frame Output is unavailable; an MR-to-VR fallback keeps its informational notice until MR works or Stop.
      await evaluate(`document.querySelector('[data-surface="display"]').click()`);
      await until(`document.querySelector('[data-surface="display"]').getAttribute('aria-selected')==='true' && ${idle('#component-settings [name="headsetMode"]')}`);
      const notice = `document.querySelector('[data-headset-mode-fallback]')`;
      const show = (headset: object | undefined, phase = 'running') => {
        const run = { ...server.panel.runner.state(), projectId: 'headset-proof', platform: 'headset', phase, startedMs: Date.now(), ...(headset ? { headset } : {}) };
        (server.panel.runner as any).s = run; server.hub.send('run', run);
      };
      const entered = { stage: 'enter', pageLoaded: true, frameReady: false };
      show({ ...entered, mrFallback: true });
      await until(`${notice}?.textContent.trim() === "Mixed reality isn't available in this browser. Running in VR."`);
      assert.equal(await evaluate(`${mode}.disabled`), true, 'Output is unavailable before an immersive frame');
      assert.equal(await evaluate(`${notice}.classList.contains('tone-info')`), true, 'the notice is blue information, not a warning or an error');
      show(entered);
      await until(`!${notice}`);
      show({ ...entered, mrFallback: true });
      await until(`!!${notice}`);
      show(undefined, 'idle');
      await until(`!${notice} && !${mode}.disabled`);
      assert.equal(Object.hasOwn(await manifest(), 'headset'), false, 'Headset inputs are Run settings, not app.json fields');
      assert.equal((await portable()).platform, 'headset');
    });
  } finally { await server.close(); }
});
