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

test('Headset Pointer shares its look across sources, preserves other inputs during saves, and takes live changes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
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
      assert.deepEqual(await evaluate(`${field('[data-run-param="controllerModels"]')}.closest('.dropdown').dataset.options.split('|')`), ['off', 'simple', 'realistic']);
      // Asked for: CONTROLLER holds Controller models, named Style; RAY POINTER and DOT carry their switch (Hand ray, Dot)
      // at the right end of their heading row, and each names its colour Color. Hand ray turns on the hand's ray only, so
      // its tooltip says so.
      const groups = () => evaluate(`[...document.querySelectorAll('#component-settings .pointer-layout section')].map(section => {
        const heading = section.querySelector('h3'), toggle = section.querySelector('input[role="switch"]');
        const h = heading.getBoundingClientRect(), s = toggle?.closest('.ds-switch').getBoundingClientRect(), r = section.getBoundingClientRect();
        return [heading.textContent, [...section.querySelectorAll('.ds-field-label')].map(f => f.firstChild.textContent),
          toggle ? [toggle.getAttribute('aria-label'), s.left > h.right && s.top < h.bottom && s.bottom > h.top, Math.round(r.right - s.right)] : null];
      })`);
      assert.deepEqual(await groups(), [['Controller', ['Style'], null], ['Ray pointer', ['Color'], ['Ray pointer', true, 0]], ['Dot', ['Color', 'Style', 'Scale'], ['Dot', true, 0]]]);
      assert.equal(await evaluate(`${field('[data-run-param="handRay"]')}.closest('.ds-switch').dataset.dsTooltipTitle`), 'Hand ray: tracked hands point at controls out of reach. Controllers always point.');
      assert.deepEqual(await evaluate(`['pointerRayColor', 'pointerDotColor'].map(n => document.querySelector('#component-settings [data-component-color="' + n + '"]').getAttribute('aria-label'))`), ['Choose ray color', 'Choose dot color']);
      // Asked for: the preview draws the hand at the controller's scale, never smaller. Each one's height in preview units:
      // the hand's skin-coloured pixels, and the controller's opaque grey ones below and right of the app panel.
      const [hand, controller] = await evaluate(`(() => {
        const c = document.querySelector('#component-settings .pointer-illustration'), k = c.width / 720, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        const height = (alpha, test) => { let top = Infinity, bottom = -Infinity;
          for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4;
            if (d[i + 3] > alpha && test(d[i], d[i + 1], d[i + 2], x / k, y / k)) { top = Math.min(top, y); bottom = Math.max(bottom, y); } }
          return (bottom - top) / k; };
        return [height(150, (r, g, b) => r > 150 && r - b > 30), height(240, (r, g, b, x, y) => x > 560 && y > 225 && r < 120 && Math.abs(r - b) < 25)];
      })()`) as number[];
      assert.ok(hand >= controller * 0.9, `the hand (${hand}) is drawn at least about as tall as the controller (${controller})`);
      assert.deepEqual(await evaluate(`['pointerRayColor','pointerDotStyle','pointerDotScale','pointerDotColor'].map(n => document.querySelector('#component-settings [name="'+n+'"]')?.value)`),
        ['#ffffff', 'dot', '1', '#7cc4ff'], 'the starting values keep today\'s look');
      await evaluate(`(() => {
        const fetchNow = window.fetchBeforeHold = window.fetch;
        window.releaseSave = null;
        window.fetch = async (input, options) => {
          if (options?.method === 'PUT' && new URL(String(input), location.href).pathname === '/api/projects/headset-proof/portable-run') {
            await new Promise(resolve => { window.releaseSave = resolve; });
          }
          return fetchNow(input, options);
        };
      })()`);
      try {
        await evaluate(`(() => {
          window.dotSwatch = document.querySelector('[data-component-color="pointerDotColor"]');
          window.raySwatch = document.querySelector('[data-component-color="pointerRayColor"]');
          const input = ${field('[name="pointerDotColor"]')};
          input.value = '#112233';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await until(`!!window.releaseSave`);
        assert.deepEqual(await evaluate(`[
          window.dotSwatch === document.querySelector('[data-component-color="pointerDotColor"]'), window.dotSwatch.disabled,
          window.raySwatch === document.querySelector('[data-component-color="pointerRayColor"]'), window.raySwatch.disabled,
          window.raySwatch.dataset.colorValue
        ]`), [true, true, true, false, '#ffffff']);
      } finally {
        await evaluate(`window.fetch = window.fetchBeforeHold; window.releaseSave?.()`);
      }
      await until(`(() => { const swatch = document.querySelector('[data-component-color="pointerDotColor"]'); return swatch && !swatch.disabled && swatch.dataset.colorValue === '#112233'; })()`);
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r => r.json()).then(v => v.values.pointer?.dotColor === '#112233')`);
      await change('[name="pointerDotStyle"]', 'ring-dot');
      await change('[name="pointerRayColor"]', '#ff8800');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>v.values.pointer?.dotStyle==='ring-dot'&&v.values.pointer?.dotColor==='#112233'&&v.values.pointer?.rayColor==='#ff8800')`);
      assert.deepEqual((await portable()).values.pointer, { dotStyle: 'ring-dot', dotColor: '#112233', rayColor: '#ff8800' }, 'only the edited choices are saved');
      await evaluate(`${field('[name="pointerRayDot"]')}.click()`);
      await until(`!${field('[name="pointerDotStyle"]')} && !${field('[name="pointerRayDot"]')}.disabled`);
      await evaluate(`${field('[name="pointerRayDot"]')}.click()`);
      await until(`!!${field('[name="pointerDotStyle"]')} && !${field('[name="pointerRayDot"]')}.disabled`);
      assert.equal(await evaluate(`${field('[name="pointerDotStyle"]')}.value`), 'ring-dot', 'Dot Off hides its adjustments without losing them');
      // Ray pointer off shows no Color as Dot off does, but only while nothing draws a ray: a controller's Simple ray or
      // Realistic style draws one whatever Hand ray says.
      const saved = (check: string) => until(`fetch('/api/projects/headset-proof/portable-run').then(r => r.json()).then(v => { const g = v.values.general ?? {}; return ${check}; })`);
      await change('[data-run-param="controllerModels"]', 'off');
      await saved(`g.controllerModels === 'off'`);
      await until(`!${field('[name="pointerRayColor"]')}`);
      assert.deepEqual((await groups() as unknown[][]).map(group => group.slice(0, 2)), [['Controller', ['Style']], ['Ray pointer', []], ['Dot', ['Color', 'Style', 'Scale']]]);
      await evaluate(`${field('[data-run-param="handRay"]')}.click()`);
      await saved(`g.handRay === true`);
      await until(`!!${field('[name="pointerRayColor"]')} && !${field('[data-run-param="handRay"]')}.disabled`);
      await evaluate(`${field('[data-run-param="handRay"]')}.click()`);
      await saved(`g.handRay !== true`);
      await until(`!${field('[data-run-param="handRay"]')}.disabled`);
      await change('[data-run-param="controllerModels"]', 'realistic');
      await saved(`g.handRay !== true && (g.controllerModels ?? 'realistic') === 'realistic'`);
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
        assert.equal(await evaluate(`${field('[name="pointerDotStyle"]')}.closest('.dropdown').querySelector('.dropdown-btn').disabled`), false, 'Pointer stays editable while the app runs');
        await change('[name="pointerDotStyle"]', 'ring');
        assert.equal(await evaluate(`${field('[data-run-param="controllerModels"]')}.closest('.dropdown').querySelector('.dropdown-btn').disabled`), false, 'Controller models stays editable while the app runs');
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
