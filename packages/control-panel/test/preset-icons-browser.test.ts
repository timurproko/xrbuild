import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Every presets icon opens its menu on a real mouse press: the Run tab, the Run and Hands dialogs from Settings, and the
// Hands and Debug pages. The menu must show on screen, not only exist hidden behind a page-wide close.
test('every presets icon opens its menu on a real click', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const artifacts = path.join(REPO, '.artifacts'); await fs.mkdir(artifacts, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(artifacts, 'preset-icons-'));
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse', 'keyboard', 'hand'] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
  const post = (url: string, body: object, method = 'POST') => fetch(server.url + url, { method, headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  // A Hands preset for the app, so its Settings show Hands with the gear enabled.
  const hands = await fetch(server.url + 'api/hands/presets').then(r => r.json());
  const added = await post('api/hands/presets', { name: 'Showcase', revision: hands.revision });
  assert.ok(added.selected?.startsWith('p-'));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
    const wait = async (expression: string, message = expression) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(40); } assert.fail(message); };
    const press = async (selector: string) => {
      await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return !!e&&!e.disabled&&e.getBoundingClientRect().width>0})()`, `${selector} is shown`);
      const at = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    };
    const opens = async (slot: string, where: string) => {
      await press(`${slot} [data-presets-button]`);
      await sleep(150);
      // Open, laid out and on top where it is drawn, so a person sees and can use it.
      await wait(`(()=>{const m=document.querySelector(${JSON.stringify(`${slot} .xrb-preset-menu`)});if(!m||m.hidden)return false;const r=m.getBoundingClientRect();return r.height>0&&document.elementFromPoint(r.x+r.width/2,r.y+Math.min(12,r.height/2))?.closest('.xrb-preset-menu')===m&&/Save preset/.test(m.textContent)})()`, `${where}: the presets menu opens on a click`);
      await press(`${slot} [data-presets-button]`);
      await wait(`document.querySelector(${JSON.stringify(`${slot} .xrb-preset-menu`)})?.hidden !== false`, `${where}: a second click closes the menu`);
    };
    await navigate(`${server.url}?project=sample`, `!!document.querySelector('[data-id="sample"]')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await wait(`!!document.querySelector('[data-surface="display"]')`);
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    await opens('.project-workflow-tabs .run-presets', 'Run tab');
    await press('[data-run-adjust]');
    await wait(`!!document.querySelector('.run-adjust-dialog[open]')`);
    // The header icons share one box and line, so the Run and Hands dialog headers match.
    const headerIcon = (dialog: string, icon: string) => evaluate(`(()=>{const d=document.querySelector('${dialog}[open]'),i=d.querySelector('${icon}').getBoundingClientRect();return [i.width,i.height,Math.round(i.top-d.getBoundingClientRect().top)]})()`);
    const runIcon = await headerIcon('.run-adjust-dialog', '.run-adjust-icon');
    assert.equal(await evaluate(`!!document.querySelector('.run-adjust-dialog .run-adjust-icon svg circle')`), true, 'Run uses the outlined play-circle icon');
    await opens('.run-adjust-dialog .run-adjust-presets', 'Run dialog');
    assert.equal(await evaluate(`!!document.querySelector('.run-adjust-dialog[open]')`), true, 'closing the menu leaves the dialog open');
    await evaluate(`document.querySelector('.run-adjust-dialog').close()`);
    await press('[data-hands-adjust]');
    await wait(`!!document.querySelector('.hands-adjust-dialog[open] .hands-adjust-presets [data-presets-button]') && !document.querySelector('.hands-adjust-body.is-loading')`);
    assert.deepEqual(await headerIcon('.hands-adjust-dialog', '.hands-adjust-icon'), runIcon, 'the Hands and Run header icons line up');
    await opens('.hands-adjust-dialog .hands-adjust-presets', 'Hands dialog');
    await evaluate(`document.querySelector('.hands-adjust-dialog').close()`);
    await navigate(server.url + 'hands/', `!!document.querySelector('.hands-presets [data-presets-button]') && !!document.querySelector('[data-field="sizeFactor"]')?.value`);
    await opens('.hands-presets', 'Hands page');
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-presets [data-presets-button]')`);
    await opens('#debug-presets', 'Debug page');
  });
});
