import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

// Asked for: controller models, Hand ray and the pointer look as separate settings in a Pointer tab, with the ray's colour and the
// dot's style, size and colour; Controller models ordered Off, Simple ray, Realistic.
test('Headset apps get a Pointer tab: Ray and Dot follow Controllers and Hands, each choice is saved, and a running app takes them live', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'headset-pointer-tab' });
  const project = path.join(workspace, 'projects/Apps/headset-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Headset proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Headset proof</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo: REPO, workspace, port });
  server.panel.packagers = { found: [{ dir: REPO, packager }, { dir: REPO, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] }, run: HEADSET_DECLARATION }], problems: [] } as any;
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const portable = () => fetch(`${server.url}api/projects/headset-proof/portable-run`).then(r => r.json());
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      const field = (selector: string) => `document.querySelector('#component-settings ${selector}')`;
      const change = (selector: string, value: string) => evaluate(`{const f=${field(selector)};f.value=${JSON.stringify(value)};f.dispatchEvent(new Event('change',{bubbles:true}))}`);
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await until(`!!document.querySelector('#settings-tab-pointer')`);
      await evaluate(`document.querySelector('#settings-tab-pointer').click()`);
      await until(`!!${field('[name="pointerDotStyle"]')}`);
      assert.deepEqual(await evaluate(`${field('[data-run-param="controllerModels"]')}.closest('.dropdown').dataset.options.split('|')`), ['off', 'simple', 'realistic'], 'Controller models moved here, Off first');
      assert.equal(await evaluate(`!!${field('[data-run-param="handRay"]')}`), true, 'Hand ray is here while Hands is on');
      assert.deepEqual(await evaluate(`['pointerRayColor','pointerDotStyle','pointerDotScale','pointerDotColor'].map(n => document.querySelector('#component-settings [name="'+n+'"]')?.value)`),
        ['#ffffff', 'dot', '1', '#7cc4ff'], 'the starting values keep today\'s look');
      await change('[name="pointerDotStyle"]', 'ring-dot');
      await change('[name="pointerDotColor"]', '#112233');
      await change('[name="pointerRayColor"]', '#ff8800');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>v.values.pointer?.dotStyle==='ring-dot'&&v.values.pointer?.dotColor==='#112233'&&v.values.pointer?.rayColor==='#ff8800')`);
      assert.deepEqual((await portable()).values.pointer, { dotStyle: 'ring-dot', dotColor: '#112233', rayColor: '#ff8800' }, 'only the edited choices are saved');
      // While a Headset Run plays, the same controls change that run only and are never saved.
      const panel = server.panel as any, idle = panel.runner.state();
      panel.runner.s = { ...idle, projectId: 'headset-proof', phase: 'running', platform: 'headset', startedMs: Date.now() };
      panel.previewProjection = { route: '/preview/headset-proof/', token: 'token', session: 'session', projectId: 'headset-proof',
        headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } } } };
      const scope = '/api/headset-pointer?project=headset-proof&route=/preview/headset-proof/&token=token&session=session';
      try {
        await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
        await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
        await until(`!!document.querySelector('#settings-tab-pointer')`);
        await evaluate(`document.querySelector('#settings-tab-pointer').click()`);
        await until(`!!${field('[name="pointerDotStyle"]')}`);
        assert.equal(await evaluate(`${field('[name="pointerDotStyle"]')}.disabled || ${field('[data-run-param="controllerModels"]')}.disabled`), false, 'the Pointer controls stay editable while the app runs');
        await change('[name="pointerDotStyle"]', 'ring');
        await change('[data-run-param="controllerModels"]', 'simple');
        const read = () => fetch(new URL(scope, server.url)).then(r => r.json());
        for (let i = 0; i < 50; i++) { const v = await read(); if (v.pointer.dotStyle === 'ring' && v.controllerModels === 'simple') break; await sleep(100); }
        assert.equal((await read()).controllerModels, 'simple');
        assert.equal((await read()).pointer.dotStyle, 'ring');
        assert.equal((await portable()).values.pointer.dotStyle, 'ring-dot', 'the run\'s change is not saved');
        // Asked for: Input (Hands, Controllers) changes while a Headset Run plays, for that run only.
        assert.equal(await evaluate(`${field('[name="headsetInputs"]')}.disabled`), false, 'Input stays editable while the app runs');
        await change('[name="headsetInputs"]', JSON.stringify(['controller']));
        for (let i = 0; i < 50; i++) { if ((await read()).hands === false) break; await sleep(100); }
        assert.deepEqual([(await read()).hands, (await read()).controllers], [false, true], 'Hands off reaches the page, Controllers stays on');
        await until(`!${field('[data-run-param="handRay"]')}`);
        assert.equal((await portable()).values.general?.inputs, undefined, 'the run\'s Input is not saved');
      } finally { panel.previewProjection = null; panel.runner.s = idle; }
    });
  } finally { await server.close(); }
});
