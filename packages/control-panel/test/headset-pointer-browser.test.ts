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

// Asked for on the approved Pointer tab design: a Controller switch, a Mode of Hands and Controllers for Ray pointer and
// for Dot, unlabelled colour circles and a round dot style item; then, after approval, Dot's row reads Mode, Color, Style
// with both Modes ending together. Each choice is saved, changes a running app only, and the preview follows it.
test('Headset Pointer chooses the controller and each input\'s ray and dot, keeps other choices during saves, and takes live changes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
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
      const button = (name: string) => `${field(`[name="${name}"]`)}.closest('.dropdown').querySelector('.dropdown-btn')`;
      const change = (selector: string, value: string) => evaluate(`{const f=${field(selector)};f.value=${JSON.stringify(value)};f.dispatchEvent(new Event('change',{bubbles:true}))}`);
      // A control is disabled while its last save runs, so a person changes it again only once that save ends.
      const choose = async (name: string, inputs: string[]) => { await until(`!${button(name)}.disabled`); await change(`[name="${name}"]`, JSON.stringify(inputs)); };
      const toggleController = async () => { await until(`!${field('[name="pointerController"]')}.disabled`); await evaluate(`${field('[name="pointerController"]')}.click()`); };
      const saved = async (group: 'general' | 'pointer', check: (g: Record<string, unknown>) => boolean) => {
        let g: Record<string, unknown> = {};
        for (let i = 0; i < 100; i++) { g = (await portable()).values[group] ?? {}; if (check(g)) return; await sleep(100); }
        assert.fail(`saved ${group} is ${JSON.stringify(g)}`);
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]')`);
      await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
      await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await until(`!!document.querySelector('#settings-tab-pointer')`);
      await evaluate(`document.querySelector('#settings-tab-pointer').click()`);
      await until(`!!${field('[name="pointerDotStyle"]')}`);
      // Controller is a switch at the right end of its heading; Ray pointer and Dot have a Mode and no switch, Dot its Scale.
      const groups = () => evaluate(`[...document.querySelectorAll('#component-settings .pointer-layout section')].map(section => {
        const heading = section.querySelector('h3'), toggle = section.querySelector('input[role="switch"]');
        const h = heading.getBoundingClientRect(), s = toggle?.closest('.ds-switch').getBoundingClientRect(), r = section.getBoundingClientRect();
        return [heading.textContent, [...section.querySelectorAll('.ds-field-label')].map(f => f.firstChild.textContent),
          toggle ? [toggle.getAttribute('aria-label'), s.left > h.right && s.top < h.bottom && s.bottom > h.top, Math.round(r.right - s.right)] : null];
      })`);
      assert.deepEqual(await groups(), [['Controller', [], ['Controller', true, 0]], ['Ray pointer', ['Mode'], null], ['Dot', ['Mode', 'Scale'], null]]);
      // Asked for: On or Off after the Controller switch, as on the panel's other switches; the track keeps its place when
      // the word changes, and the switch still ends at the section's edge.
      const controllerSwitch = `(() => { const input = ${field('[name="pointerController"]')}, wrapper = input.closest('.ds-switch'), t = input.getBoundingClientRect();
        return { word: wrapper.innerText.trim(), track: [t.left, t.right], edge: Math.round(input.closest('section').getBoundingClientRect().right - wrapper.getBoundingClientRect().right) }; })()`;
      const switchedOn = await evaluate(controllerSwitch) as { word: string; track: number[]; edge: number };
      assert.deepEqual([switchedOn.word, switchedOn.edge], ['On', 0]);
      // Each Mode fills its row and shows its chevron. Both end at one edge, and a colour circle follows each, in one column;
      // Dot's style item, the colour circle's size, comes last, and Ray pointer keeps its place empty.
      const rows = await evaluate(`(() => {
        const box = e => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
        const row = name => { const input = document.querySelector('#component-settings [name="' + name + '"]');
          return [input.closest('.dropdown').querySelector('.dropdown-btn'), ...input.closest('.field-with-status').querySelectorAll('.component-color, .ds-select-swatch .dropdown-btn, .ds-select-swatch:empty')]; };
        const ray = row('pointerMode'), dot = row('pointerDotMode');
        const section = document.querySelector('#component-settings .pointer-layout section').getBoundingClientRect();
        return { ray: ray.map(box), dot: dot.map(box), start: Math.round(section.left), end: Math.round(section.right),
          chevrons: [ray[0], dot[0]].map(b => getComputedStyle(b, '::after').display), parts: dot.slice(1).map(e => e.matches('.component-color') ? 'color' : 'style') };
      })()`);
      assert.deepEqual([rows.ray[0].left, rows.ray[0].right], [rows.dot[0].left, rows.dot[0].right], 'both Modes span the same width');
      assert.equal(rows.ray[1].left, rows.dot[1].left, 'both colour circles sit in one column');
      assert.deepEqual(rows.parts, ['color', 'style'], 'Dot reads Mode, Color, Style');
      assert.deepEqual([rows.dot[2].width, rows.dot[2].height], [rows.dot[1].width, rows.dot[1].height], 'the style item is the colour circle\'s size');
      assert.deepEqual([rows.ray[2].right, rows.dot[2].right], [rows.end, rows.end], 'each row runs to the section\'s end');
      assert.deepEqual([rows.ray[0].left, rows.dot[0].left], [rows.start, rows.start], 'each Mode starts its row');
      assert.deepEqual(rows.chevrons, ['block', 'block']);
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
      // A saved app keeps its look: the realistic controller with its ray, a controller dot and no hand ray or hand dot.
      assert.deepEqual(await evaluate(`['pointerMode','pointerDotMode','pointerRayColor','pointerDotStyle','pointerDotScale','pointerDotColor'].map(n => document.querySelector('#component-settings [name="'+n+'"]')?.value)`),
        ['["controller"]', '["controller"]', '#ffffff', 'dot', '1', '#7cc4ff'], 'the starting values keep today\'s look');
      assert.equal(await evaluate(`${field('[name="pointerController"]')}.checked`), true);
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
          input.value = '#22dd66';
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
      await until(`(() => { const swatch = document.querySelector('[data-component-color="pointerDotColor"]'); return swatch && !swatch.disabled && swatch.dataset.colorValue === '#22dd66'; })()`);
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r => r.json()).then(v => v.values.pointer?.dotColor === '#22dd66')`);
      await change('[name="pointerDotStyle"]', 'ring-dot');
      await change('[name="pointerRayColor"]', '#ff8800');
      await until(`fetch('/api/projects/headset-proof/portable-run').then(r=>r.json()).then(v=>v.values.pointer?.dotStyle==='ring-dot'&&v.values.pointer?.dotColor==='#22dd66'&&v.values.pointer?.rayColor==='#ff8800')`);
      assert.deepEqual((await portable()).values.pointer, { dotStyle: 'ring-dot', dotColor: '#22dd66', rayColor: '#ff8800' }, 'only the edited choices are saved');
      // What the preview draws, read from its pixels in preview units: the green dot at each button a pointer hits (the
      // hand's Start, the controller's Settings) and the orange ray between each pointer and its button.
      const drawn = () => evaluate(`(() => {
        const c = document.querySelector('#component-settings .pointer-illustration'), k = c.width / 720, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        const count = (x0, y0, x1, y1, test) => { let n = 0;
          for (let y = Math.round(y0 * k); y < y1 * k; y++) for (let x = Math.round(x0 * k); x < x1 * k; x++) { const i = (y * c.width + x) * 4; if (d[i + 3] > 200 && test(d[i], d[i + 1], d[i + 2])) n++; }
          return n > 3; };
        const dot = (r, g, b) => g > 170 && r < 100 && b > 50 && b < 160, ray = (r, g, b) => r > 200 && g > 90 && g < 180 && b < 60;
        return { handRay: count(100, 165, 215, 300, ray), handDot: count(205, 131, 235, 161, dot), controllerRay: count(510, 160, 570, 240, ray), controllerDot: count(487, 133, 517, 163, dot) };
      })()`);
      const shows = async (expected: Record<string, boolean>) => {
        let last: unknown;
        for (let i = 0; i < 50; i++) { last = await drawn(); if (JSON.stringify(last) === JSON.stringify(expected)) return; await sleep(100); }
        assert.deepEqual(last, expected, 'the preview follows the Pointer choices');
      };
      await shows({ handRay: false, handDot: false, controllerRay: true, controllerDot: true });
      // Dot's Mode None draws no dot and keeps the style item, colour circle and Scale in place, disabled, with their values.
      await choose('pointerDotMode', []);
      await saved('pointer', g => g.rayDot === false && g.handDot === false && g.controllerDot === false);
      await until(`${button('pointerDotStyle')}.disabled && ${field('[data-component-color="pointerDotColor"]')}.disabled && ${field('[name="pointerDotScale"]')}.disabled`);
      assert.equal(await evaluate(`${button('pointerDotMode')}.textContent.trim()`), 'None');
      await shows({ handRay: false, handDot: false, controllerRay: true, controllerDot: false });
      // Asked for: a hand's dot shows in the preview without the hand ray.
      await choose('pointerDotMode', ['hand']);
      await saved('pointer', g => g.rayDot === true && g.handDot === true && g.controllerDot === false);
      await until(`!${button('pointerDotStyle')}.disabled && !${field('[data-component-color="pointerDotColor"]')}.disabled && !${field('[name="pointerDotScale"]')}.disabled`);
      assert.equal(await evaluate(`${field('[name="pointerDotStyle"]')}.value`), 'ring-dot', 'None kept the dot\'s style');
      await shows({ handRay: false, handDot: true, controllerRay: true, controllerDot: false });
      await choose('pointerDotMode', ['hand', 'controller']);
      await saved('pointer', g => g.rayDot === true && g.handDot === true && g.controllerDot === true);
      await until(`${button('pointerDotMode')}.textContent.trim() === '2 selected'`);
      // The Controller switch draws the model; Controllers in Ray pointer's Mode draws its ray. Each is saved as the stored
      // Controller models, with controllerRay false only for the model without its ray.
      await toggleController();
      await saved('general', g => g.controllerModels === 'simple');
      assert.deepEqual(await evaluate(controllerSwitch), { ...switchedOn, word: 'Off' }, 'Off takes On\'s place and the track stays put');
      await shows({ handRay: false, handDot: true, controllerRay: true, controllerDot: true });
      await choose('pointerMode', []);
      await saved('general', g => g.controllerModels === 'off' && g.handRay !== true);
      await until(`${field('[data-component-color="pointerRayColor"]')}.disabled && ${button('pointerMode')}.textContent.trim() === 'None'`);
      await shows({ handRay: false, handDot: true, controllerRay: false, controllerDot: true });
      await choose('pointerMode', ['hand']);
      await saved('general', g => g.controllerModels === 'off' && g.handRay === true);
      await until(`!${field('[data-component-color="pointerRayColor"]')}.disabled`);
      await shows({ handRay: true, handDot: true, controllerRay: false, controllerDot: true });
      await toggleController();
      await saved('general', g => (g.controllerModels ?? 'realistic') === 'realistic' && g.controllerRay === false && g.handRay === true);
      await shows({ handRay: true, handDot: true, controllerRay: false, controllerDot: true });
      await choose('pointerMode', ['hand', 'controller']);
      await saved('general', g => (g.controllerModels ?? 'realistic') === 'realistic' && g.controllerRay === undefined && g.handRay === true);
      await until(`${button('pointerMode')}.textContent.trim() === '2 selected'`);
      await shows({ handRay: true, handDot: true, controllerRay: true, controllerDot: true });
      await choose('pointerMode', ['controller']);
      await saved('general', g => g.handRay !== true && (g.controllerModels ?? 'realistic') === 'realistic');
      // While a Headset Run plays, the same controls change that run only and are never saved.
      const panel = server.panel as any, idle = panel.runner.state();
      panel.runner.s = { ...idle, projectId: 'headset-proof', phase: 'running', platform: 'headset', startedMs: Date.now() };
      panel.previewProjection = { route: '/preview/headset-proof/', token: 'token', session: 'session', projectId: 'headset-proof',
        headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } } } };
      const scope = '/api/headset-pointer?project=headset-proof&route=/preview/headset-proof/&token=token&session=session';
      const read = () => fetch(new URL(scope, server.url)).then(r => r.json());
      const live = async (check: (v: any) => boolean) => { let v: any; for (let i = 0; i < 50; i++) { v = await read(); if (check(v)) return v; await sleep(100); } assert.fail(`the run never took the change: ${JSON.stringify(v)}`); };
      try {
        await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
        await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Headset proof').click()`);
        await until(`!!document.querySelector('#settings-tab-pointer')`);
        await evaluate(`document.querySelector('#settings-tab-pointer').click()`);
        await until(`!!${field('[name="pointerDotStyle"]')}`);
        assert.equal(await evaluate(`${button('pointerDotStyle')}.disabled`), false, 'Pointer stays editable while the app runs');
        await change('[name="pointerDotStyle"]', 'ring');
        assert.deepEqual(await evaluate(`[${field('[name="pointerController"]')}.disabled, ${button('pointerMode')}.disabled, ${button('pointerDotMode')}.disabled]`), [false, false, false], 'the Controller switch and both Modes stay editable while the app runs');
        await toggleController();
        await live(v => v.controllerModels === 'simple' && v.controllerRay === true && v.pointer.dotStyle === 'ring');
        await until(`!${field('[name="pointerController"]')}.checked && !${field('[name="pointerController"]')}.disabled`);
        await choose('pointerMode', ['hand']);
        await live(v => v.controllerModels === 'off' && v.handRay === true);
        await until(`!${button('pointerMode')}.disabled && ${button('pointerMode')}.textContent.trim() === 'Hands'`);
        await toggleController();
        await live(v => v.controllerModels === 'realistic' && v.controllerRay === false);
        await until(`!${button('pointerDotMode')}.disabled`);
        await choose('pointerDotMode', ['hand']);
        await live(v => v.pointer.handDot === true && v.pointer.controllerDot === false && v.pointer.rayDot === true);
        const values = (await portable()).values;
        assert.deepEqual([values.pointer.dotStyle, values.pointer.controllerDot, values.general?.handRay ?? false, values.general?.controllerRay], ['ring-dot', true, false, undefined], 'the run\'s changes are not saved');
        // Asked for: Input (Hands, Controllers) changes while a Headset Run plays, for that run only. Each Mode then offers
        // only the inputs Input has, and the hidden hand choice keeps its value.
        assert.equal(await evaluate(`${field('[name="headsetInputs"]')}.disabled`), false, 'Input stays editable while the app runs');
        await change('[name="headsetInputs"]', JSON.stringify(['controller']));
        const v = await live(v => v.hands === false);
        assert.deepEqual([v.controllers, v.handRay, v.pointer.handDot], [true, true, true], 'Hands off reaches the page; Controllers and the hidden hand choices stay');
        await until(`${field('[name="pointerMode"]')}.closest('.dropdown').dataset.options === 'controller' && ${field('[name="pointerDotMode"]')}.closest('.dropdown').dataset.options === 'controller'`);
        assert.equal((await portable()).values.general?.inputs, undefined, 'the run\'s Input is not saved');
      } finally { panel.previewProjection = null; panel.runner.s = idle; }
    });
  } finally { await server.close(); }
});
