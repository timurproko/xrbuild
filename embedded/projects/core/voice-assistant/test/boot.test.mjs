import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import config from '../vite.config.js';

// Reported: on Desktop the app opened as a blank window, because start-up read two hooks from the wrong object and threw.
// The other tests mount the scene themselves, so this one starts the app through src/main.tsx as a window does.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Counts the pixels of a screenshot that differ from its corner, which is the background. */
const DIFFERING = data => `(async () => {
  const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
  const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data, [r, g, b] = pixels;
  let different = 0;
  for (let i = 0; i < pixels.length; i += 4) if (Math.abs(pixels[i] - r) + Math.abs(pixels[i + 1] - g) + Math.abs(pixels[i + 2] - b) > 60) different++;
  return different;
})()`;

const browser = async () => (await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href)).withBrowser;

/** Builds src/main.tsx as a window loads it and serves it; `use` gets the port and the query that points every model host at it. */
async function withApp(use) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const entry = fileURLToPath(new URL('../src/main.tsx', import.meta.url));
  const [bundle] = await build({
    ...config, root, configFile: false, logLevel: 'silent',
    define: { ...config.define, 'process.env.NODE_ENV': '"production"' },
    build: { write: false, target: 'es2022', lib: { entry, formats: ['es'], fileName: () => 'main.js' } },
  });
  const outputs = new Map(bundle.output.map(output => [`/${output.fileName}`, output]));
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><style>body{margin:0;overflow:hidden}</style><script type="module" src="/main.js"></script><body></body>'); return; }
    const output = outputs.get(path);
    if (!output) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', output.type === 'chunk' ? 'text/javascript' : 'application/octet-stream');
    res.end(output.type === 'chunk' ? output.code : output.source);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  // No model or speech file is fetched: every host the app reads them from is this server, which has none.
  const port = server.address().port, here = encodeURIComponent(`http://127.0.0.1:${port}/none/`);
  const hosts = ['voice-models', 'voice-runtime', 'voice-speech-runtime', 'voice-speech-models'].map(name => `${name}=${here}`).join('&');
  try { await use(port, hosts); } finally { await new Promise(resolve => server.close(resolve)); }
}

test('the app starts through main.tsx without an error and draws its test app', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async () => {
  const withBrowser = await browser();
  await withApp(async (port, hosts) => {
    await withBrowser(async ({ send, on, navigate, evaluate }) => {
      const thrown = [];
      // A speech file the server does not have fails its worker, which is expected here and not a start-up error.
      on('Runtime.exceptionThrown', ({ exceptionDetails }) => { const said = exceptionDetails.exception?.description ?? exceptionDetails.text; if (!/speech worker failed/.test(said)) thrown.push(said); } );
      await send('Runtime.enable');
      await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
      await navigate(`http://127.0.0.1:${port}/?${hosts}`, 'true');
      // The app marks the body ready after three drawn frames, which its start-up reaches only if nothing before it threw.
      for (let waited = 0; !await evaluate("document.body.classList.contains('ready')"); waited += 100) {
        assert.deepEqual(thrown, [], 'start-up threw');
        assert.ok(waited < 20000, 'the app drew its first frames');
        await sleep(100);
      }
      await sleep(500);
      assert.deepEqual(thrown, [], 'the app threw while starting');
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const drawn = await evaluate(DIFFERING(data));
      assert.ok(drawn > 5000, `the test app is drawn over the background: ${drawn} pixels differ`);
    });
  });
});

// Reported: the developer view kept saying the commands model was loading after it was ready. It read the status only when
// something else drew it again, and a model worker that could not start left it loading for good. This server cannot start
// the worker (it sends worker files as plain bytes) and has no model file, so loading must give way to failed on its own.
test('the developer view shows the commands model leave loading', { skip: !process.env.XRB_TEST_BROWSER, timeout: 180000 }, async () => {
  const withBrowser = await browser();
  await withApp(async (port, hosts) => {
    await withBrowser(async ({ navigate, evaluate }) => {
      const status = `document.querySelector('[data-voice="model-status"]')?.textContent`;
      await navigate(`http://127.0.0.1:${port}/?voice-developer&${hosts}`, `!!${status}`);
      let said = await evaluate(status);
      for (let waited = 0; !said.startsWith('Commands model: failed'); waited += 100) {
        assert.ok(waited < 20000, `the status still says: ${said}`);
        await sleep(100);
        said = await evaluate(status);
      }
      assert.match(said, /^Commands model: failed · \S/, 'it names why');
    });
  });
});
