import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Asked for (XR2-1271): a running Headset app whose page is cut off from the panel for longer than its 4 s lease comes back into
// immersive mode by itself once the link returns; where the headset browser refuses that without a person, the panel is told.
const URL_OF_APP = 'http://localhost:8444/?app-immersive-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458&app-headset-entry=runtime';
const LEASE_MS = 4_000;

async function runtimeBundle() {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/headset-lapse.ts'), name: 'lapse', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  return bundle.output.find(asset => asset.type === 'chunk')!.code;
}

type Send = (method: string, params?: object) => Promise<any>;
type On = <T>(method: string, listener: (params: T) => void) => () => void;

/** The panel and the gateway in front of it, played by the test: every report gets 204 while the link is up and a refused connection while it is cut. */
async function playPanel(send: Send, on: On) {
  const state = { cut: false, reports: [] as string[] };
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:8444/*' }] });
  on<{ requestId: string; request: { url: string; postData?: string } }>('Fetch.requestPaused', ({ requestId, request }) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/headset/frame') {
      if (state.cut) { void send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }); return; }
      state.reports.push(JSON.parse(request.postData!).stage);
      void send('Fetch.fulfillRequest', { requestId, responseCode: 204 });
    } else if (pathname === '/') {
      void send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from('<!doctype html><title>Headset app</title>').toString('base64') });
    } else void send('Fetch.fulfillRequest', { requestId, responseCode: 404 });
  });
  return state;
}

const until = async (condition: () => unknown, what: string, ms = 8_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await condition()) return;
  assert.fail(`Timed out: ${what}`);
};

async function startApp(code: string, { navigate, evaluate, send, on }: { navigate: (url: string, ready: string) => Promise<void>; evaluate: (expression: string) => Promise<any>; send: Send; on: On }) {
  const panel = await playPanel(send, on);
  await navigate(URL_OF_APP, '!!document.body');
  await evaluate(`(async () => { ${code}\n window.__lapse = await lapse.headsetLapse(); return true; })()`);
  await until(() => evaluate('window.__lapse.presenting()'), 'the app enters immersive mode');
  await until(() => panel.reports.includes('frame'), 'the panel hears the first frame');
  return panel;
}

test('a headset page cut off for longer than its lease enters immersive mode again when the link returns', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40_000 }, async () => {
  const code = await runtimeBundle();
  await withBrowser(async browser => {
    const { evaluate } = browser;
    const panel = await startApp(code, browser);
    panel.cut = true;
    await sleep(LEASE_MS + 1_500);
    assert.equal(await evaluate('window.__lapse.presenting()'), false, 'the lease ending retires the session while the panel cannot be reached');
    const before = panel.reports.length;
    panel.cut = false;
    await until(() => evaluate('window.__lapse.presenting()'), 'the app is back in immersive mode once the link returns');
    assert.deepEqual(await evaluate('window.__lapse.requests()'), ['immersive-ar', 'immersive-ar'], 'the same session kind is asked for again, so the chosen Output stays');
    await until(() => panel.reports.slice(before).includes('frame'), 'the panel hears a frame from the new session');
    const heard = panel.reports.slice(before);
    assert.ok(heard.indexOf('exited') >= 0 && heard.indexOf('exited') < heard.indexOf('frame'), 'the panel is told the old session ended before the new one draws');
    await evaluate('window.__lapse.close()');
  });
});

test('where the browser refuses a session nobody asked for, the page offers Enter and tells the panel instead of failing the run', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40_000 }, async () => {
  const code = await runtimeBundle();
  await withBrowser(async browser => {
    const { evaluate } = browser;
    const panel = await startApp(code, browser);
    await evaluate('window.__lapse.refuse(true)');
    panel.cut = true;
    await sleep(LEASE_MS + 1_500);
    const before = panel.reports.length;
    panel.cut = false;
    await until(() => panel.reports.slice(before).includes('reenter-blocked'), 'the panel is told a person must press Enter');
    assert.ok(!panel.reports.slice(before).includes('rejected'), 'a refused re-entry is not a refused run');
    assert.deepEqual(await evaluate('window.__lapse.buttons()'), ['Enter']);
    await evaluate('window.__lapse.refuse(false)');
    await evaluate('window.__lapse.press()');
    await until(() => evaluate('window.__lapse.presenting()'), 'Enter puts the app back in immersive mode');
    await until(() => evaluate('window.__lapse.buttons().length === 0'), 'Enter goes away while the app is immersive');
    await evaluate('window.__lapse.close()');
  });
});
