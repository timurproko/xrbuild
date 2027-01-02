import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import config from '../vite.config.js';

// Reported: in a window of another shape than the display the test app's title was cut off, Glow covered Size and the
// controls stood in no order. A mono view crops such a window, so every shape must keep each part whole and apart.
const SHAPES = [
  { name: 'the reported window (about 4:3)', width: 1100, height: 800 },
  { name: 'a wide window', width: 1600, height: 700 },
  { name: 'a narrow window', width: 700, height: 780 },
];
// The voice pill under the grid: the microphone, the caption and the language chip, and, when a long question is asked, what was said and
// its three answers with Cancel. The buttons keep their titles hidden, so they are measured by their empty names.
const SPEECH = ['Microphone', 'Listening · say a command', 'EN'];
const DESIGN = ['Design a gift', 'red, size 40%, silk ribbon, not wrapped, glow 50%', 'Color', 'Ribbon', 'Gift wrap', 'Size', 'Glow', 'Turn', 'Next'];
const REVIEW = ['Review the order', '1 x red gift', 'Quantity', 'Gift card', 'Back', 'Order'];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('both states of the test app fit whole, without overlaps, in a window of any shape', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async () => {
  const { withBrowser } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const entry = fileURLToPath(new URL('./layout-probe.tsx', import.meta.url));
  const [bundle] = await build({
    ...config, root, configFile: false, logLevel: 'silent',
    define: { ...config.define, 'process.env.NODE_ENV': '"production"' },
    build: { write: false, target: 'es2022', lib: { entry, formats: ['es'], fileName: () => 'main.js' } },
  });
  const outputs = new Map(bundle.output.map(output => [`/${output.fileName}`, output]));
  const server = http.createServer((req, res) => {
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><style>body{margin:0;overflow:hidden}</style><script type="module" src="/main.js"></script><body></body>'); return; }
    const output = outputs.get(req.url);
    if (!output) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', output.type === 'chunk' ? 'text/javascript' : 'application/octet-stream');
    res.end(output.type === 'chunk' ? output.code : output.source);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ send, navigate, evaluate }) => {
      const resize = async ({ width, height }) => {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        // The runtime sizes its view on the window's resize event and the layout follows on the next frames.
        const from = await evaluate('window.layout.frames()');
        for (let waited = 0; await evaluate('window.layout.frames()') < from + 5; waited += 20) {
          assert.ok(waited < 10000, 'the app kept drawing frames');
          await sleep(20);
        }
        assert.deepEqual(await evaluate('[innerWidth, innerHeight]'), [width, height]);
      };
      const check = async (state, expected, busy) => {
        await evaluate(`window.layout.speak(${busy})`);
        for (const shape of SHAPES) {
          await resize(shape);
          const parts = await evaluate('window.layout.measure()');
          const where = `${state} in ${shape.name}: ${JSON.stringify(parts.map(({ name, ...rect }) => [name, ...Object.values(rect).map(Math.round)]))}`;
          const names = parts.map(part => part.name);
          if (!busy) assert.deepEqual([...names].sort(), [...expected, ...SPEECH].sort(), where);
          else {
            for (const name of expected) assert.ok(names.includes(name), `${name} is drawn; ${where}`);
            for (const name of ['Microphone', 'EN']) assert.ok(names.includes(name), `${name} is drawn; ${where}`);
            assert.equal(names.filter(name => name === '').length, 4, `the three answers and Cancel are drawn; ${where}`);
            assert.ok(names.some(name => name.startsWith('You said')), `what was said is drawn; ${where}`);
            assert.equal(names.length, expected.length + 3 + 4 + 1, `the caption and the heard words are drawn; ${where}`);
          }
          for (const part of parts) {
            assert.ok([part.left, part.top, part.right, part.bottom].every(Number.isFinite), `${part.name} is drawn; ${where}`);
            assert.ok(part.left >= 0 && part.top >= 0 && part.right <= shape.width && part.bottom <= shape.height, `${part.name} is whole; ${where}`);
          }
          for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!overlap(a, b), `${a.name} and ${b.name} are apart; ${where}`);
        }
      };
      await send('Emulation.setDeviceMetricsOverride', { ...SHAPES[0], deviceScaleFactor: 1, mobile: false });
      await navigate(`http://127.0.0.1:${server.address().port}/`, '!!window.layout && window.layout.frames() > 3');
      await check('the design state', DESIGN, false);
      await check('the design state with speech', DESIGN, true);
      await evaluate('window.layout.next()');
      for (let waited = 0; await evaluate('window.layout.scene()') !== 'review'; waited += 20) { assert.ok(waited < 5000, 'Next opens the review state'); await sleep(20); }
      await check('the review state', REVIEW, false);
      await check('the review state with speech', REVIEW, true);
    });
  } finally { await new Promise(resolve => server.close(resolve)); }
});
