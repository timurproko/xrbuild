import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { previewNoticesDocument } from '../src/preview-notices-document.ts';
import { relayPreviewNotice } from '@app/runtime/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const repo = path.resolve(import.meta.dirname, '../../..');
const runtimeSource = await fs.readFile(path.join(repo, 'packages/runtime/src/index.ts'), 'utf8');
const start = runtimeSource.indexOf('  private showHandProblem(');
const end = runtimeSource.indexOf('\n  private addXrButton(', start);
assert.ok(start > 0 && end > start);
// Exercise the real notice method without a WebGL renderer, devices or standalone peer installation.
const fixture = `const relayPreviewNotice = ${relayPreviewNotice.toString()};\n` + stripTypeScriptTypes(`class RuntimeNoticeFixture {
  managedHandPolicy=true; handIngress={policy:'webxr'}; disposed=false;
  handProblemNotice: {remove():void}|null=null;
  ${runtimeSource.slice(start, end)}
}`);

test('preview bootstrap precedes app modules and standalone runtime retains its fallback', () => {
  const html = '<html><head><script type="module">app()</script></head></html>';
  assert.ok(previewNoticesDocument(html).indexOf('app-runtime-notice') < previewNoticesDocument(html).indexOf('app()'));
  assert.ok(previewNoticesDocument('<main>App</main>').startsWith('<script type="importmap">'), 'the scoped React map and the bootstrap come before the app markup');
  const withMap = previewNoticesDocument('<html><head><script type="importmap">{"imports":{"three":"/three.js"}}</script></head></html>');
  assert.equal(withMap.match(/type="importmap"/g)?.length, 1, 'a second import map would be rejected by browsers that take only the first');
  const merged = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(withMap)![1]!);
  assert.equal(merged.imports.three, '/three.js');
  assert.equal(merged.scopes['/design-system/'].react, '/vendor/react.js');
  const broken = '<html><head><script type="importmap">{not json</script></head></html>';
  assert.doesNotThrow(() => previewNoticesDocument(broken), 'an app whose import map is invalid keeps its document, as the browser only ignores the map');
  assert.ok(previewNoticesDocument(broken).includes('{not json'));
  const nodes: any[] = [];
  const document = Object.assign(new EventTarget(), {
    createElement: () => ({ style: {}, setAttribute() {}, remove() { nodes.splice(nodes.indexOf(this), 1); } }),
    body: { append(node: unknown) { nodes.push(node); } },
  });
  const runtime = new Function('document', 'CustomEvent', `${fixture};return new RuntimeNoticeFixture();`)(document, CustomEvent);
  runtime.showHandProblem('Hand unavailable: offline');
  assert.equal(nodes[0].textContent, 'Hand unavailable: offline');
  runtime.showHandProblem('Hand provider failed: denied');
  assert.equal(nodes.length, 1, 'replacement removes the old fallback');
  let removed = 0;
  document.addEventListener('app-runtime-notice', (event: any) => { event.detail.notice = { remove() { removed++; } }; });
  runtime.showHandProblem('Hands profile: invalid', true);
  assert.equal(nodes.length, 0, 'a host-supplied notice replaces the bar');
  runtime.showHandProblem('Hand unavailable: unsupported');
  assert.equal(removed, 1, 'the host-supplied removal handle is honoured');
  runtime.handProblemNotice.remove();
  assert.equal(removed, 2, 'successful entry/disposal can clear the host notice');
});

test('dev notice relay requires a bounded loopback preview scope and the expected parent origin', () => {
  const panel = 'http://127.0.0.1:5180';
  const query = new URLSearchParams({ 'app-preview-panel': panel, 'app-preview-route': '/preview/example/', 'app-preview-token': 'token', 'app-preview-session': 'session' });
  const messages: { data: any; origin: string }[] = [], events = new Map<string, () => void>();
  const parent = { postMessage(data: any, origin: string) { messages.push({ data, origin }); } };
  const window = { parent, location: { hostname: '127.0.0.1', search: `?${query}` }, crypto: { randomUUID: () => 'notice-id' },
    addEventListener(name: string, handler: () => void) { events.set(name, handler); }, removeEventListener(name: string) { events.delete(name); } };
  const document = { referrer: `${panel}/pages/fullscreen-preview.html` };
  const relay = new Function('window', 'document', `return (${relayPreviewNotice.toString()});`)(window, document);
  const handle = relay('early notice');
  assert.equal(messages[0].origin, panel);
  assert.equal(messages[0].data.message, 'early notice');
  events.get('pagehide')!(); handle.remove();
  assert.equal(messages.length, 2, 'page exit and disposal send one scoped clear');
  assert.equal(messages[1].data.message, null);
  assert.equal(messages[1].data.id, messages[0].data.id);
  for (const [key, value] of [['app-preview-panel', 'https://remote.test'], ['app-preview-route', '/not-preview/'], ['app-preview-token', ''], ['app-preview-session', 'x'.repeat(129)]]) {
    const invalid = new URLSearchParams(query); invalid.set(key, value); window.location.search = `?${invalid}`;
    assert.equal(relay('unscoped'), null, key);
  }
  window.location.search = `?${query}`; document.referrer = 'http://localhost:9999/';
  assert.equal(relay('foreign parent'), null);
  assert.equal(messages.length, 2);
});

test('browser previews reuse isolated shared toasts with dismissal, replacement and clearing', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000,
}, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'preview-notices' });
  const project = path.join(workspace, 'projects/Apps/notice');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Notice', kind: 'app', entry: 'dist', target: 'webxr' }));
  await fs.writeFile(path.join(project, 'dist/index.html'), `<html><head><style>body{background:rgb(10,20,30)}p{margin:31px}</style></head><body><p id="app">App content</p><script type="module">${fixture};window.runtime=new RuntimeNoticeFixture();runtime.showHandProblem('Hand unavailable: WebXR is not supported in this browser.');</script></body></html>`);
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${port}`;
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const root = `document.querySelector('[data-preview-notices]')?.shadowRoot`;
      const toast = `${root}?.querySelector('.ds-toast:not([data-leaving])')`;
      for (const wrapped of [false, true]) {
        const target = `${origin}/preview/notice/`;
        const url = wrapped ? `${origin}/pages/fullscreen-preview.html?${new URLSearchParams({ route: '/preview/notice/', token: 'notice-test-token' })}#${target}` : target;
        await navigate(url, wrapped ? `!!document.querySelector('#preview')?.contentWindow?.runtime` : `!!window.runtime`);
        // Evaluate in the app document for both direct and fullscreen-wrapper previews.
        const app = async (expression: string) => evaluate(wrapped ? `document.querySelector('#preview').contentWindow.eval(${JSON.stringify(expression)})` : expression);
        for (let i = 0; i < 50 && !await app(`!!${toast}`); i++) await sleep(50);
        assert.equal(await app(`${toast}.querySelector('strong').textContent`), 'Hand unavailable');
        assert.equal(await app(`${toast}.querySelector('.ds-toast-body > span').textContent`), 'WebXR is not supported in this browser.');
        assert.equal(await app(`document.querySelector('p[role="status"]') === null`), true, 'the bar is absent');
        assert.equal(await app(`getComputedStyle(document.body).backgroundColor`), 'rgb(10, 20, 30)', 'app styles are untouched');
        assert.equal(await app(`getComputedStyle(document.querySelector('#app')).margin`), '31px');
        assert.equal(await app(`${toast}.getBoundingClientRect().right <= innerWidth - 15`), true);
        for (const [theme, background] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(22, 28, 37)']]) {
          await app(`document.querySelector('[data-preview-notices]').dataset.theme=${JSON.stringify(theme)}`);
          assert.equal(await app(`getComputedStyle(${toast}).backgroundColor`), background);
        }
        await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
        assert.equal(await app(`${toast}.getBoundingClientRect().left >= 15`), true, 'narrow previews keep the card on screen');
        const button = await app(`JSON.stringify(${toast}.querySelector('button').getBoundingClientRect().toJSON())`);
        const rect = JSON.parse(button);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, button: 'left', clickCount: 1 });
        await sleep(250);
        assert.equal(await app(`!!${toast}`), false, 'the X is actually clickable over the app');
        await app(`runtime.showHandProblem('Hand provider failed: permission denied');runtime.showHandProblem('Hands profile: invalid settings',true)`);
        await sleep(100);
        assert.equal(await app(`${root}.querySelectorAll('.ds-toast').length`), 1, 'rapid notices replace, not stack');
        assert.equal(await app(`${toast}.querySelector('strong').textContent`), 'Hands profile');
        await app(`runtime.handProblemNotice.remove()`);
        assert.equal(await app(`!!${toast}`), false, 'clearing a runtime notice removes its toast');
        await app(`runtime.handIngress.policy='off';runtime.showHandProblem('Hand unavailable: hidden')`);
        await sleep(50);
        assert.equal(await app(`!!${toast}`), false, 'off/native policies keep their existing suppression');
        await send('Emulation.clearDeviceMetricsOverride');
      }
    });
  } finally { await panel.close(); }
});

test('managed separate dev-origin iframe relays early notices, dismissal and removal without panel assets in the app', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000,
}, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'dev-preview-notices' });
  const panel = createServer({ repo, workspace, port: await freePort() });
  const origin = panel.url.replace(/\/$/, '');
  const requests: string[] = [];
  const dev = http.createServer((req, res) => {
    requests.push(req.url!);
    res.setHeader('content-type', 'text/html');
    // This is a separate origin, served without the panel's HTML injection or notification assets.
    res.end(`<html><head><style>body{background:rgb(10,20,30)}p{margin:31px}</style></head><body><p id="app">Dev app content</p><script type="module">
      ${fixture};window.runtime=new RuntimeNoticeFixture();
      runtime.showHandProblem('Hand unavailable: first early notice');
      runtime.showHandProblem('Hand provider failed: early replacement');
      const report=()=>parent.postMessage({type:'notice-fixture-state',bar:!!document.querySelector('p[role="status"]'),host:!!document.querySelector('[data-preview-notices]'),background:getComputedStyle(document.body).backgroundColor,margin:getComputedStyle(document.querySelector('#app')).margin},${JSON.stringify(origin)});
      addEventListener('message',event=>{
        if(event.source!==parent||event.origin!==${JSON.stringify(origin)}||event.data?.type!=='notice-fixture-command')return;
        if(event.data.action==='replace')runtime.showHandProblem('Hands profile: replacement');
        if(event.data.action==='clear')runtime.handProblemNotice.remove();
        if(event.data.action==='replace-clear'){runtime.showHandProblem('Hand unavailable: removed immediately');runtime.handProblemNotice.remove();}
        if(event.data.action==='pagehide')dispatchEvent(new Event('pagehide'));
        report();
      });report();
    </script></body></html>`);
  });
  try {
    await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
    await new Promise<void>(resolve => dev.listen(0, '127.0.0.1', resolve));
    const devOrigin = `http://127.0.0.1:${(dev.address() as { port: number }).port}`;
    assert.notEqual(devOrigin, origin);
    const route = '/preview/dev-notice/', token = 'dev-notice-token', session = 'dev-notice-session';
    const target = new URL('/dev-app', devOrigin);
    for (const [key, value] of Object.entries({ panel: origin, route, token, session })) target.searchParams.set(`app-preview-${key}`, value);
    const wrapper = `${origin}/pages/fullscreen-preview.html?${new URLSearchParams({ route, token, session })}#${target.href}`;
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.noticeMessages=[];addEventListener('message',event=>{if(event.origin!==${JSON.stringify(devOrigin)})return;if(event.data?.type==='notice-fixture-state')window.fixtureState=event.data;if(event.data?.type==='app-preview-notice')noticeMessages.push(event.data);});` });
      const until = async (expression: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); }
        assert.fail(expression);
      };
      const root = `document.querySelector('[data-preview-notices]')?.shadowRoot`;
      const toast = `${root}?.querySelector('.ds-toast:not([data-leaving])')`;
      const command = async (action: string) => {
        await evaluate(`window.fixtureState=null;document.querySelector('#preview').contentWindow.postMessage({type:'notice-fixture-command',action:${JSON.stringify(action)}},${JSON.stringify(devOrigin)})`);
        await until('!!window.fixtureState');
      };
      await navigate(wrapper, '!!window.fixtureState');
      await until(`!!${toast}`);
      assert.equal(await evaluate(`${toast}.querySelector('strong').textContent`), 'Hand provider failed');
      assert.equal(await evaluate(`${toast}.querySelector('.ds-toast-body > span').textContent`), 'early replacement');
      assert.equal(await evaluate(`${root}.querySelectorAll('.ds-toast').length`), 1, 'early replacement does not stack while CSS loads');
      assert.deepEqual(await evaluate('fixtureState'), { type: 'notice-fixture-state', bar: false, host: false, background: 'rgb(10, 20, 30)', margin: '31px' });
      assert.equal(await evaluate('document.querySelector("#preview").src'), target.href, 'the iframe really targets the separate dev server');
      const rect = await evaluate(`${toast}.querySelector('button').getBoundingClientRect().toJSON()`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, button: 'left', clickCount: 1 });
      await sleep(250);
      assert.equal(await evaluate(`!!${toast}`), false, 'shared dismissal is clickable above the cross-origin app');
      await command('replace'); await until(`!!${toast}`);
      assert.equal(await evaluate(`${toast}.querySelector('strong').textContent`), 'Hands profile');
      // Wrong origin/source or stale scope must not display notices or clear the current one.
      await evaluate(`(()=>{const base={type:'app-preview-notice',route:${JSON.stringify(route)},token:${JSON.stringify(token)},session:${JSON.stringify(session)},id:'untrusted',message:'Forged notice'};for(const extra of [{token:'wrong'},{session:'old'},{route:'/preview/other/'}])dispatchEvent(new MessageEvent('message',{source:document.querySelector('#preview').contentWindow,origin:${JSON.stringify(devOrigin)},data:{...base,...extra}}));dispatchEvent(new MessageEvent('message',{source:window,origin:${JSON.stringify(devOrigin)},data:base}));dispatchEvent(new MessageEvent('message',{source:document.querySelector('#preview').contentWindow,origin:'http://localhost:1',data:base}));dispatchEvent(new MessageEvent('message',{source:document.querySelector('#preview').contentWindow,origin:${JSON.stringify(devOrigin)},data:{...base,message:null}}));})()`);
      await sleep(100);
      assert.equal(await evaluate(`${toast}.querySelector('strong').textContent`), 'Hands profile');
      assert.equal(await evaluate(`${root}.querySelectorAll('.ds-toast').length`), 1);
      await command('clear'); await until(`!${toast}`);
      await command('replace-clear'); await sleep(150);
      assert.equal(await evaluate(`!!${toast}`), false, 'immediate removal cannot be resurrected by asynchronous rendering');
      await command('replace'); await until(`!!${toast}`);
      await command('pagehide'); await until(`!${toast}`);
      assert.equal(await evaluate('fixtureState.bar'), false);
      assert.ok(!requests.some(url => /preview-notices|design-system|toast\.js/.test(url)), 'no panel assets are requested from the dev app origin');
      if (process.env.XRB_TEST_ARTIFACTS) {
        await command('replace'); await until(`!!${toast}`);
        const image = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(process.env.XRB_TEST_ARTIFACTS, 'dev-origin-notice-toast.png'), Buffer.from(image.data, 'base64'));
      }
      // A stylesheet failure retains bounded readable/dismissible feedback, not a lost notice.
      await send('Network.enable');
      await send('Network.setBlockedURLs', { urls: [`${origin}/design-system/design-system.css`] });
      const fallbackWrapper = new URL(wrapper);
      fallbackWrapper.searchParams.set('case', 'stylesheet-blocked');
      await navigate(fallbackWrapper.href, '!!window.fixtureState');
      await until(`!!document.querySelector('[role="alert"] button')`);
      assert.equal(await evaluate(`document.querySelector('[role="alert"]').textContent.includes('early replacement')`), true);
      await evaluate(`document.querySelector('[role="alert"] button').click()`);
      assert.equal(await evaluate(`!!document.querySelector('[role="alert"]')`), false);
      await send('Network.setBlockedURLs', { urls: [] });
      await navigate(target.href, '!!window.runtime');
      assert.equal(await evaluate(`!!document.querySelector('p[role="status"]')`), true, 'a direct standalone dev page retains its independent fallback');
      assert.equal(await evaluate(`!!document.querySelector('[data-preview-notices]')`), false);
    });
  } finally {
    dev.closeAllConnections(); await new Promise<void>(resolve => dev.close(() => resolve()));
    await panel.close();
  }
});

// Review: a previewed app's own import map must survive next to the toast's React scopes, and an invalid one must not fail the document.
test('a served preview keeps its own import map beside the toast scopes, and an invalid map still loads the app', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000,
}, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'preview-maps' });
  const apps = {
    mapped: `<script type="importmap">{"imports":{"app-dep":"/vendor/react.js"}}</script>`,
    broken: `<script type="importmap">{not json</script>`,
  };
  for (const [name, map] of Object.entries(apps)) {
    const project = path.join(workspace, 'projects/Apps', name);
    await fs.mkdir(path.join(project, 'dist'), { recursive: true });
    await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name, kind: 'app', entry: 'dist', target: 'webxr' }));
    await fs.writeFile(path.join(project, 'dist/index.html'), `<html><head>${map}</head><body><main id="app">App</main><script type="module">window.appRan=true;try{const dep=await import('app-dep');window.dep=typeof dep.createElement}catch{window.dep='unmapped'}document.dispatchEvent(new CustomEvent('app-runtime-notice',{detail:{message:'Hand unavailable: offline'}}));</script></body></html>`);
  }
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const toast = `document.querySelector('[data-preview-notices]')?.shadowRoot?.querySelector('.ds-toast')`;
      await navigate(`http://127.0.0.1:${port}/preview/mapped/`, `window.dep !== undefined`);
      for (let i = 0; i < 60 && !await evaluate(`!!${toast}`); i++) await sleep(50);
      assert.equal(await evaluate(`document.querySelectorAll('script[type=importmap]').length`), 1, 'one import map');
      assert.equal(await evaluate(`window.dep`), 'function', "the app's own mapping still resolves");
      assert.equal(await evaluate(`${toast}.querySelector('strong').textContent`), 'Hand unavailable', 'the toast uses the merged scopes');
      await navigate(`http://127.0.0.1:${port}/preview/broken/`, `window.appRan === true`);
      for (let i = 0; i < 60 && !await evaluate(`!!document.querySelector('p[role=status]')`); i++) await sleep(50);
      assert.equal(await evaluate(`document.querySelector('#app').textContent`), 'App', 'the document loads');
      assert.equal(await evaluate(`document.querySelector('p[role=status]')?.textContent`), 'Hand unavailable: offline', 'the plain notice is the fallback');
    });
  } finally { await panel.close(); }
});
