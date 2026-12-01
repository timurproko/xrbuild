import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { createServer } from '../src/server.ts';
import { previewNoticesDocument } from '../src/preview-notices-document.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const repo = path.resolve(import.meta.dirname, '../../..');
const runtimeSource = await fs.readFile(path.join(repo, 'packages/runtime/src/index.ts'), 'utf8');
const start = runtimeSource.indexOf('  private showHandProblem(');
const end = runtimeSource.indexOf('\n  private addXrButton(', start);
assert.ok(start > 0 && end > start);
// Exercise the real notice method without a WebGL renderer, devices or standalone peer installation.
const fixture = stripTypeScriptTypes(`class RuntimeNoticeFixture {
  managedHandPolicy=true; handIngress={policy:'webxr'}; disposed=false;
  handProblemNotice: {remove():void}|null=null;
  ${runtimeSource.slice(start, end)}
}`);

test('preview bootstrap precedes app modules and standalone runtime retains its fallback', () => {
  const html = '<html><head><script type="module">app()</script></head></html>';
  assert.ok(previewNoticesDocument(html).indexOf('app-runtime-notice') < previewNoticesDocument(html).indexOf('app()'));
  assert.ok(previewNoticesDocument('<main>App</main>').startsWith('<script>'));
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

test('browser previews reuse isolated shared toasts with dismissal, replacement and clearing', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: 60000,
}, async () => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'preview-notices-'));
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
      const toast = `${root}?.querySelector('.xrb-toast:not([data-leaving])')`;
      for (const wrapped of [false, true]) {
        const target = `${origin}/preview/notice/`;
        const url = wrapped ? `${origin}/fullscreen-preview.html?${new URLSearchParams({ target, route: '/preview/notice/', token: 'notice-test-token' })}` : target;
        await navigate(url, wrapped ? `!!document.querySelector('#preview')?.contentWindow?.runtime` : `!!window.runtime`);
        // Evaluate in the app document for both direct and fullscreen-wrapper previews.
        const app = async (expression: string) => evaluate(wrapped ? `document.querySelector('#preview').contentWindow.eval(${JSON.stringify(expression)})` : expression);
        for (let i = 0; i < 50 && !await app(`!!${toast}`); i++) await sleep(50);
        assert.equal(await app(`${toast}.querySelector('strong').textContent`), 'Hand unavailable');
        assert.equal(await app(`${toast}.querySelector('.xrb-toast-body > span').textContent`), 'WebXR is not supported in this browser.');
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
        assert.equal(await app(`${root}.querySelectorAll('.xrb-toast').length`), 1, 'rapid notices replace, not stack');
        assert.equal(await app(`${toast}.querySelector('strong').textContent`), 'Hands profile');
        await app(`runtime.handProblemNotice.remove()`);
        assert.equal(await app(`!!${toast}`), false, 'clearing a runtime notice removes its toast');
        await app(`runtime.handIngress.policy='off';runtime.showHandProblem('Hand unavailable: hidden')`);
        await sleep(50);
        assert.equal(await app(`!!${toast}`), false, 'off/native policies keep their existing suppression');
        await send('Emulation.clearDeviceMetricsOverride');
      }
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
