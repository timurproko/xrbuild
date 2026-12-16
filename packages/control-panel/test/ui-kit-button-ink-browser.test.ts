import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { withBrowser } from './browser-fixture.ts';

// Real canvas glyphs and the production pointer binding, without a panel, device, or GPU requirement.
test('UI Kit cap glyph ink follows browser pointer holds, cancellation, disable and live theme changes', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const entry = `
    import * as THREE from 'three';
    import { Interactor } from '@app/runtime';
    import { Button, glassTheme, accentThemeFor, setMuted } from '@app/runtime/ui';
    setMuted(true);
    const canvas = document.querySelector('canvas'), scene = new THREE.Scene(), ix = new Interactor();
    const buttons = ['pill', 'round'].map((shape, i) => {
      const button = new Button({ title: shape, shape, text: 'Press', icon: [['line', { x1: 4, y1: 12, x2: 20, y2: 12 }]], theme: 'glass' });
      button.position.x = i ? 0.1 : -0.1;
      scene.add(button); button.attach(ix);
      return button;
    });
    scene.updateMatrixWorld(true);
    ix.bindMouse(canvas, u => new THREE.Ray(new THREE.Vector3((u - 0.5) * 0.4, 0, 1), new THREE.Vector3(0, 0, -1)));
    const step = (frames = 1) => {
      for (let i = 0; i < frames; i++) { ix.update([], 1); for (const button of buttons) button.update(0.1); }
    };
    const ink = i => {
      const { material } = buttons[i].cap.children[1].children[0];
      const c = material.map.image;
      const rgba = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const pixel = rgba.findIndex((value, j) => j % 4 === 3 && value === 255) - 3;
      if (pixel < 0) throw Error('Empty glyph texture');
      return [material.color.getHexString(), Array.from(rgba.slice(pixel, pixel + 3))];
    };
    const opacity = i => {
      const { material, geometry } = buttons[i].cap.children[1].children[0];
      const colors = geometry.getAttribute('color');
      return { opacity: material.opacity, inkAlpha: material.vertexColors && colors?.itemSize === 4
        ? Array.from({length: colors.count}, (_, j) => colors.getW(j)) : [1] };
    };
    const alphaTheme = (rest, pressed) => {
      const withOpacity = role => ({ ...glassTheme.visuals[role], material: authored => {
        const material = glassTheme.visuals[role].material(authored);
        material.opacity = 0.65;
        return material;
      } });
      return { ...glassTheme, colors: { ...glassTheme.colors, onCap: rest, onCapPressed: pressed },
        visuals: { ...glassTheme.visuals, label: withOpacity('label'), icon: withOpacity('icon') } };
    };
    window.fixture = { step, ink, opacity, glass: glassTheme.colors.onCapPressed.slice(1),
      alphaTheme: (i, rest, pressed) => buttons[i].setTheme(alphaTheme(rest, pressed)),
      cancel: () => canvas.dispatchEvent(new PointerEvent('pointercancel', {pointerId: 1})),
      enable: (i, enabled) => buttons[i].setEnabled(enabled),
      theme: (i, kind) => buttons[i].setTheme(kind === 'blue' ? accentThemeFor('#168aff')
        : kind === 'glass' ? glassTheme : { ...glassTheme, colors: { ...glassTheme.colors, onCap: 'rgb(0 255 255)',
          onCapPressed: kind === 'custom' ? 'rgb(85 17 136)' : undefined } }),
      hold: i => buttons[i].poke.state.held, clicks: i => buttons[i].clicks,
    };
  `;
  const bundle = await build({ stdin: { contents: entry, resolveDir: import.meta.dirname }, bundle: true, write: false, format: 'esm',
    nodePaths: [fileURLToPath(new URL('../node_modules', import.meta.resolve('@app/runtime')))], external: ['n8ao'] });
  const server = createServer((req, res) => {
    if (req.url === '/fixture.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><style>body{margin:0}</style><canvas width="400" height="160"></canvas><script type="module" src="/fixture.js"></script>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, '!!window.fixture');
    const glassInk = await evaluate('fixture.glass');
    for (const [i, x] of [100, 300].entries()) {
      const pointer = (type: 'mousePressed' | 'mouseReleased') => send('Input.dispatchMouseEvent', { type, x, y: 80, button: 'left', clickCount: 1 });
      const step = (frames = 1) => evaluate(`fixture.step(${frames})`);
      const ink = () => evaluate(`fixture.ink(${i})`);
      const held = () => evaluate(`fixture.hold(${i})`);
      assert.deepEqual(await ink(), ['ffffff', [255, 255, 255]]);
      await pointer('mousePressed'); await step();
      assert.equal(await held(), true);
      assert.deepEqual(await ink(), [glassInk, [255, 255, 255]], 'held ink tints an unchanged white texture');
      await evaluate(`fixture.theme(${i}, 'custom')`);
      assert.deepEqual(await ink(), ['551188', [255, 255, 255]]);
      await evaluate(`fixture.theme(${i}, 'blue')`);
      assert.deepEqual(await ink(), ['ffffff', [255, 255, 255]]);
      assert.equal(await held(), true);
      await evaluate(`fixture.theme(${i}, 'normal-only')`);
      assert.deepEqual(await ink(), ['ffffff', [0, 255, 255]], 'without pressed ink the ordinary CSS color is in the canvas');
      await evaluate(`fixture.theme(${i}, 'custom')`);
      assert.deepEqual(await ink(), ['551188', [255, 255, 255]], 'modern CSS syntax supplies the held endpoint');
      await pointer('mouseReleased'); await step(10);
      assert.equal(await held(), false);
      assert.deepEqual(await ink(), ['00ffff', [255, 255, 255]], 'release restores the ordinary CSS color, not a prior blend');
      await pointer('mousePressed'); await step();
      assert.deepEqual(await ink(), ['551188', [255, 255, 255]]);
      await pointer('mouseReleased'); await step(10);
      assert.deepEqual(await ink(), ['00ffff', [255, 255, 255]], 'repeated presses use the same endpoints');
      await evaluate(`fixture.theme(${i}, 'glass')`);

      await pointer('mousePressed'); await step();
      assert.equal(await held(), true);
      await evaluate('fixture.cancel()'); await step(10);
      assert.equal(await held(), false);
      assert.deepEqual(await ink(), ['ffffff', [255, 255, 255]]);
      await pointer('mouseReleased');

      await pointer('mousePressed'); await step();
      assert.equal(await held(), true);
      await evaluate(`fixture.enable(${i}, false)`); await step(10);
      assert.equal(await held(), false);
      await pointer('mouseReleased');
      await evaluate(`fixture.enable(${i}, true)`); await step(10);
      assert.deepEqual(await ink(), ['ffffff', [255, 255, 255]]);
      assert.equal(await evaluate(`fixture.clicks(${i})`), 4);

      const alphaOf = () => evaluate(`fixture.opacity(${i})`) as Promise<{ opacity: number; inkAlpha: number[] }>;
      const assertAlpha = async (value: number) => {
        const { opacity, inkAlpha } = await alphaOf();
        assert.equal(opacity, 0.65, 'the theme still owns overall glyph opacity');
        assert.ok(inkAlpha.length > 1 && inkAlpha.every(a => Math.abs(a - value) < 0.001), `vertex alpha ${inkAlpha} should be ${value}`);
      };
      const alphaTheme = (rest: string, pressed: string) => evaluate(`fixture.alphaTheme(${i}, ${JSON.stringify(rest)}, ${JSON.stringify(pressed)})`);
      const cyan = 'rgb(0 255 255 / 60%)', red = 'rgb(255 0 0 / 40%)';
      await alphaTheme(cyan, red);
      await assertAlpha(0.6);
      assert.deepEqual(await ink(), ['00ffff', [255, 255, 255]]);
      await pointer('mousePressed'); await step();
      await assertAlpha(0.4);
      assert.deepEqual(await ink(), ['ff0000', [255, 255, 255]]);
      await alphaTheme(cyan, 'transparent');
      await assertAlpha(0);
      assert.equal(await held(), true, 'transparent ink does not disturb capture');
      await pointer('mouseReleased'); await step();
      const { inkAlpha: [recovering] } = await alphaOf();
      assert.ok(recovering > 0 && recovering < 0.6, 'ink alpha follows return travel');
      assert.deepEqual(await ink(), ['00ffff', [255, 255, 255]], 'fading from transparent does not darken the cyan ink');
      await step(10); await assertAlpha(0.6);
      await alphaTheme('transparent', red);
      await assertAlpha(0);
      await pointer('mousePressed'); await step(); await assertAlpha(0.4);
      await pointer('mouseReleased'); await step(10); await assertAlpha(0);
      await evaluate(`fixture.theme(${i}, 'glass')`);
      assert.deepEqual(await alphaOf(), { opacity: 1, inkAlpha: [1] }, 'theme replacement retires the independent alpha channel');
    }
  });
});
