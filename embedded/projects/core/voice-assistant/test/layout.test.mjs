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
// The parts each step draws, by the text on them: the labels outside a control and every control's title or its own text.
const HEAD = ['Gift Workshop', 'Steps'];
const REVIEW = [...HEAD, 'Gift', 'Teddy bear', 'Edit gift', 'Customize', 'Gold, size 5, silk ribbon, in a box, decorated', 'Edit customize', 'Card', 'Classic card to Anna: “Happy birthday!”', 'Edit card',
  'Delivery', 'Anna Smith, 12 Oak Street, 00-001 Warsaw, Poland', 'Edit delivery', 'Quantity', 'Simulated order: nothing is paid or sent.', 'Back', 'Confirm order'];
const STATES = {
  gift: [...HEAD, 'What would you like to send?', 'Point at a gift, or say its name.', 'Gift', 'Continue'],
  customize: [...HEAD, 'Teddy bear · Gold · Size 5', 'Color', 'Size', 'Ribbon', 'Packaging', 'Decoration', 'Back', 'Reset', 'Continue'],
  card: [...HEAD, 'To', 'From', 'Message', 'Card style', 'Live preview', 'Back', 'Continue'],
  delivery: [...HEAD, 'Recipient name', 'Street address', 'City', 'Postal code', 'Country', 'Shipping label', 'Back', 'Continue'],
  review: REVIEW,
  'review-dialog': [...REVIEW, 'Place the order?', '', ''],
  done: [...HEAD, '✓', 'The gift is on its way', 'Simulated order: nothing was paid or sent.', 'Start again'],
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('every step of the test app fits whole, without overlaps, in a window of any shape', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async () => {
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
      // The order dialog stands over the review on purpose, so its parts are only held to be whole, not apart from the review's.
      const check = async (state, expected, busy, overlay = false) => {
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
          if (!overlay) for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) assert.ok(!overlap(a, b), `${a.name} and ${b.name} are apart; ${where}`);
        }
      };
      await send('Emulation.setDeviceMetricsOverride', { ...SHAPES[0], deviceScaleFactor: 1, mobile: false });
      await navigate(`http://127.0.0.1:${server.address().port}/`, '!!window.layout && window.layout.frames() > 3');
      for (const scene of Object.keys(STATES)) {
        await evaluate(`window.layout.go(${JSON.stringify(scene)})`);
        assert.equal(await evaluate('window.layout.scene()'), scene);
        await check(`the ${scene} step`, STATES[scene], false, scene === 'review-dialog');
      }
      await check('the done step with speech', STATES.done, true);
    });
  } finally { await new Promise(resolve => server.close(resolve)); }
});
