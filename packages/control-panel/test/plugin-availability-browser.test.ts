import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { STUB } from './agents-stub.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 };
async function fixture(t: TestContext) {
  const workspace = await temporaryDirectory(t, { prefix: 'plugin-availability' });
  for (const id of ['sample-service', 'passive']) {
    const dir = path.join(workspace, 'plugins', id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', version: '1.0.0',
      title: id === 'passive' ? 'Passive plugin' : 'A service plugin with a deliberately long sidebar name',
      description: 'Description stays visible.', config: [{ key: 'name', label: 'Name', type: 'text', default: 'Saved', hint: 'An optional name' },
        { key: 'count', label: 'Count', type: 'number', default: 42, hint: 'The current count' },
        { key: 'useExample', label: 'Use example', type: 'boolean', default: true },
        { key: 'apiToken', label: 'API token', type: 'text', default: 'private-test-token', advanced: true }] }));
  }
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  const runState = server.panel.runner.state.bind(server.panel.runner);
  server.panel.runner.state = () => ({ ...runState(), phase: 'starting', projectId: 'bundled:launcher', startedMs: 1 });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return server;
}

const script = `(() => {
  const real = window.fetch.bind(window);
  localStorage.setItem('panel.managedPlugin', new URLSearchParams(location.search).get('plugin') ?? 'sample-service');
  window.__pluginOps = 0;
  window.fetch = async (input, init) => {
    const url = new URL(String(input?.url ?? input), location.origin);
    if (url.pathname.startsWith('/api/plugins/manage/sample-service/') && init?.method && init.method !== 'GET') window.__pluginOps++;
    if (url.pathname !== '/api/plugins/manage') return real(input, init);
    const answer = await real(input, init);
    const inventory = await answer.json();
    const plugin = inventory.plugins.find(p => p.id === 'sample-service');
    plugin.availability = window.__availability ?? JSON.parse(sessionStorage.getItem('fixtureAvailability') || '{"state":"ready"}');
    const noSettings = inventory.plugins.find(p => p.id === 'bundled:platform-headset');
    if (noSettings) { noSettings.availability = plugin.availability; noSettings.settings = []; noSettings.panelSettings = []; noSettings.config = []; }
    if (sessionStorage.getItem('fixtureAvailability') && plugin.availability.state === 'unavailable') {
      delete plugin.config; delete plugin.configValues; delete plugin.settings; delete plugin.values;
    }
    Object.assign(inventory.plugins.find(p => p.id === 'passive'), { built: false, enabled: false });
    return new Response(JSON.stringify(inventory), { status: answer.status, headers: { 'content-type': 'application/json' } });
  };
})()`;
const pluginRow = `document.querySelector('[data-plugin="sample-service"]')`;
const dot = `${pluginRow}?.querySelector('.run-dot.plugin-issue.warn')`;
const header = `document.querySelector('.plugin-hero-card')`;
const badge = `${header}?.querySelector('[data-plugin-unavailable]:not([aria-hidden])')`;
const geometry = (selector: string) => `(() => {
  const dot = ${selector}, rect = dot.getBoundingClientRect(), row = dot.closest('button').getBoundingClientRect(), css = getComputedStyle(dot);
  return { size: [rect.width, rect.height], offset: [rect.top - row.top, row.right - rect.right], color: css.backgroundColor, halo: css.boxShadow, animation: css.animationName, opacity: css.opacity };
})()`;
const headerGeometry = `(() => [${header}, ${header}.querySelector('.plugin-roles .state.ok')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }))()`;
const field = `document.querySelector('#plugin-detail input[name="name"]')`;
const content = `document.querySelector('#plugin-detail [data-plugin-content]')`;
const cardPaint = `(() => {
  const card = document.querySelector('#plugin-detail .settings-plugin-card'), style = getComputedStyle(card);
  const previous = document.documentElement.dataset.theme;
  const result = ['dark','light'].map(theme => {
    document.documentElement.dataset.theme = theme;
    return {colours:[style.backgroundColor, style.borderTopColor],card:[style.opacity,style.filter],
      children:[...card.children].map(element=>[getComputedStyle(element).opacity,getComputedStyle(element).filter]),
      neighbours:[...document.querySelectorAll('#plugin-detail .plugin-hero-card, #plugin-detail .plugin-description')].map(e=>[getComputedStyle(e).opacity,getComputedStyle(e).filter])};
  });
  if (previous) document.documentElement.dataset.theme = previous; else delete document.documentElement.dataset.theme;
  return result;
})()`;
const unavailable = { state: 'unavailable', recovery: null, reason: 'Reconnecting.' };

async function waitFor(evaluate: (js: string) => Promise<any>, js: string) {
  for (let i = 0; i < 350; i++) { if (await evaluate(js)) return; await sleep(30); }
  assert.fail(js);
}

test('Plugins pauses immediately, then shows a shared sidebar dot and a soft header badge until recovery', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    const launcher = `document.querySelector('#projects [data-id="bundled:launcher"] .run-dot.launching')`;
    await navigate(server.url, '!!document.xrbConsole');
    await waitFor(evaluate, `!!${launcher}`);
    const starting = await evaluate(geometry(launcher));
    assert.notEqual(starting.animation, 'none');
    await navigate(`${server.url}plugins/?plugin=sample-service`, `!!${field}`);
    const initialHeader = await evaluate(headerGeometry);
    const normal = await evaluate(cardPaint);
    const assertFade = (paint: typeof normal) => {
      for (let i=0; i<paint.length; i++) {
        assert.deepEqual(paint[i].colours, normal[i].colours, 'the inactive card keeps its usual background and border');
        assert.deepEqual(paint[i].card, ['1', 'none']);
        assert.ok(paint[i].children.length > 0);
        assert.ok(paint[i].children.every((child: string[]) => child[0] === '0.45' && child[1] === 'none'));
        assert.deepEqual(paint[i].neighbours, normal[i].neighbours);
      }
    };
    const issue = await evaluate(geometry(`document.querySelector('[data-plugin="passive"] .run-dot.plugin-issue')`));
    assert.deepEqual([issue.size, issue.offset], [starting.size, starting.offset]);
    await evaluate(`${field}.value = 'Uncommitted text'; window.__beforeField = ${field}; window.__availability = ${JSON.stringify(unavailable)};`);
    await waitFor(evaluate, `${content}?.inert`);
    assert.deepEqual(await evaluate(`[${content}.dataset.pluginContent, !!${dot}, !!${badge}, ${field}.value, ${field} === window.__beforeField]`), ['paused', false, false, 'Uncommitted text', true]);
    await evaluate(`${field}.focus(); ${field}.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))`);
    assert.deepEqual(await evaluate(`[document.activeElement === ${field}, window.__pluginOps]`), [false, 0]);
    await waitFor(evaluate, `!!${dot} && !!${badge}`);
    assert.deepEqual(await evaluate(`[${badge}.textContent, ${badge}.dataset.dsTooltipTitle, ${dot}.dataset.tooltip, ${content}.dataset.pluginContent, ${pluginRow}.textContent.includes('Unavailable')]`), ['Unavailable', 'Reconnecting.', 'Unavailable. Reconnecting.', 'unavailable', false]);
    assert.deepEqual(await evaluate(geometry(dot)), { ...starting, animation: 'none', opacity: '1' });
    assert.deepEqual(await evaluate(headerGeometry), initialHeader);
    assertFade(await evaluate(cardPaint));
    assert.deepEqual(await evaluate(`(() => {
      const a = ${badge}, v = a.nextElementSibling, ar = a.getBoundingClientRect(), vr = v.getBoundingClientRect();
      return [v.textContent, ar.top === vr.top, ar.height === vr.height, getComputedStyle(a).borderRadius === getComputedStyle(v).borderRadius, vr.left - ar.right];
    })()`), ['1.0.0', true, true, true, 6]);
    const colors = await evaluate(`(() => {
      const badge = ${badge}, dot = ${dot}, card = ${header}, original = document.documentElement.dataset.theme;
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'); canvas.width = canvas.height = 1;
      const pixel = (...fills) => { ctx.clearRect(0,0,1,1); for (const fill of fills) { ctx.fillStyle = fill; ctx.fillRect(0,0,1,1); } return [...ctx.getImageData(0,0,1,1).data]; };
      const contrast = (a,b) => { const l = p => p.slice(0,3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s,v,i) => s + v * [0.2126,0.7152,0.0722][i],0); return (Math.max(l(a),l(b)) + .05) / (Math.min(l(a),l(b)) + .05); };
      const out = [];
      for (const theme of ['dark','light']) {
        document.documentElement.dataset.theme = theme;
        const paint = getComputedStyle(badge), bg = getComputedStyle(card).backgroundColor, ink = getComputedStyle(dot).backgroundColor;
        out.push({theme, sameInk: paint.color === ink, alpha: pixel(paint.backgroundColor)[3], contrast: contrast(pixel(paint.color),pixel(bg,paint.backgroundColor))});
      }
      if (original) document.documentElement.dataset.theme = original; else delete document.documentElement.dataset.theme;
      return out;
    })()`);
    for (const color of colors) {
      t.diagnostic(`${color.theme}: warning text contrast ${color.contrast.toFixed(2)}:1`);
      assert.equal(color.sameInk, true, 'the badge and sidebar dot use exactly the same warning color');
      assert.ok(color.alpha > 0 && color.alpha < 64);
      assert.ok(color.contrast >= 4.5, JSON.stringify(color));
    }
    assert.match(await evaluate(`${pluginRow}.getAttribute('aria-label')`), /Unavailable\. Reconnecting\./);
    assert.equal(await evaluate(`!document.querySelector('.plugin-enable').disabled && /Description stays visible/.test(document.querySelector('#plugin-detail').textContent)`), true);
    assert.doesNotMatch(await evaluate(`document.querySelector('#plugin-detail').textContent`), /Reconnecting|Checking|Extension unavailable|Restart the panel to use this plugin/);
    await evaluate(`window.__availability = { state: 'unavailable', recovery: 'restart', reason: 'Restart the panel to use this plugin.' };`);
    await waitFor(evaluate, `${badge}?.dataset.dsTooltipTitle === 'Restart the panel to use this plugin.' && ${dot}?.dataset.tooltip === 'Unavailable. Restart the panel to use this plugin.'`);
    await evaluate(`window.__availability = { state: 'ready' };`);
    await waitFor(evaluate, `!${dot} && !${badge} && !${content}.inert`);
    assert.deepEqual(await evaluate(headerGeometry), initialHeader);
    assert.deepEqual(await evaluate(`[${field}.value, ${field} === window.__beforeField, window.__pluginOps]`), ['Uncommitted text', true, 0]);
    await evaluate(`document.querySelector('[data-plugin="passive"]').click()`);
    await waitFor(evaluate, `!!document.querySelector('.settings-plugin-card[data-settings-owner="passive"]')`);
    assertFade(await evaluate(cardPaint));
  });
});

test('When plugin settings have never loaded, no empty Settings card is drawn', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__availability = ${JSON.stringify(unavailable)};` + script });
    await navigate(`${server.url}plugins/?plugin=sample-service`, `!!${content} && ${content}.inert`);
    assert.deepEqual(await evaluate(`[!!document.querySelector('#plugin-detail .settings-plugin-card'), !!${field}, !!${badge}]`), [false, false, false]);
    await evaluate(`window.__availability = { state: 'ready' };`);
    await waitFor(evaluate, `!!${field} && !${content}.inert`);
    assert.deepEqual(await evaluate(`[!!${dot}, !!${badge}]`), [false, false], 'short gap does not flash Unavailable');
  });
});

test('A no-settings platform has no Settings card before, during or after an unavailable reload', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    const url = `${server.url}plugins/?plugin=bundled%3Aplatform-headset`, row = `document.querySelector('[data-plugin="bundled:platform-headset"]')`;
    await navigate(url, `!!${row}`);
    await evaluate(`${row}.click()`);
    const layout = `(() => {const detail=document.querySelector('#plugin-detail');return [!!detail.querySelector('.settings-plugin-card'), detail.getBoundingClientRect().height];})()`;
    const before = await evaluate(layout);
    assert.equal(before[0],false);
    await evaluate(`sessionStorage.setItem('fixtureAvailability', ${JSON.stringify(JSON.stringify(unavailable))})`);
    await navigate(url, `!!${row}`);
    await evaluate(`${row}.click()`);
    await waitFor(evaluate, `!!document.querySelector('#plugin-detail [inert]')`);
    assert.deepEqual(await evaluate(layout),before);
    await evaluate(`sessionStorage.removeItem('fixtureAvailability');window.__availability={state:'ready'}`);
    await waitFor(evaluate, `!document.querySelector('#plugin-detail [inert]')`);
    assert.deepEqual(await evaluate(layout),before);
  });
});

test('AI snapshots preserve the settings layout and key count without key metadata', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__storageState={selected:'this-pc',state:'ready'}; window.__seedSavedKey=true; window.__seedModels=['model-a']; window.__pluginGap=sessionStorage.getItem('fixtureAiAway')==='1';` + STUB });
    const url = `${server.url}plugins/?plugin=bundled%3Aagents`;
    await navigate(url, `!!document.querySelector('[data-agents-provider]')`);
    await evaluate(`document.querySelector('.settings-owner-heading [data-tab=keys]').click()`);
    await waitFor(evaluate, `!!document.querySelector('[data-agents-keys]:not([hidden])')`);
    await evaluate(`sessionStorage.setItem('fixtureAiAway','1')`);
    await navigate(url, `!!document.querySelector('[data-agents-keys]:not([hidden])') && !!document.querySelector('[data-plugin-content][inert]')`);
    assert.match(await evaluate(`document.querySelector('[data-agents-keys]').textContent`), /Saved key/);
    assert.equal(await evaluate(`Object.keys(localStorage).filter(k=>k.startsWith('panel.settingsView.v1:')).some(k=>localStorage.getItem(k).includes('sk-…'))`), false);
    await evaluate(`window.__pluginGap=false`);
    await waitFor(evaluate, `!document.querySelector('[data-plugin-content][inert]')`);
    assert.doesNotMatch(await evaluate(`document.querySelector('[data-agents-keys]').textContent`), /Saved key/);
  });
});

test('Reload restores a safe settings snapshot and unavailable paint matches disabled paint', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    const url = `${server.url}plugins/?plugin=sample-service`;
    await navigate(url, `!!${field}`);
    await waitFor(evaluate, `Object.keys(localStorage).some(k=>k.startsWith('panel.settingsView.v1:'))`);
    assert.equal(await evaluate(`Object.keys(localStorage).filter(k=>k.startsWith('panel.settingsView.v1:')).some(k=>localStorage.getItem(k).includes('private-test-token'))`), false);
    await evaluate(`sessionStorage.setItem('fixtureAvailability', ${JSON.stringify(JSON.stringify(unavailable))})`);
    await navigate(url, `!!${field} && ${content}.inert`);
    await waitFor(evaluate, `!!${badge}`);
    const paint = `(() => {
      const card=document.querySelector('#plugin-detail .settings-plugin-card');
      const opacity = e => {let value=1; for (;e && e!==card;e=e.parentElement) value*=Number(getComputedStyle(e).opacity); return value};
      return ['.settings-owner-heading','input[name=count]','.ds-help','input[name=useExample]','summary'].map(selector=>opacity(card.querySelector(selector)));
    })()`;
    const saved = await evaluate(paint);
    assert.deepEqual(await evaluate(`[${field}.value,document.querySelector('[name=count]').value,document.querySelector('[name=useExample]').checked,document.querySelector('summary').textContent]`), ['', '42', true, 'Advanced']);
    await evaluate(`document.querySelector('[data-plugin="passive"]').click()`);
    assert.deepEqual(await evaluate(paint), saved);
    await evaluate(`document.querySelector('[data-plugin="sample-service"]').click(); sessionStorage.removeItem('fixtureAvailability'); window.__availability={state:'ready'}`);
    await waitFor(evaluate, `!!${field} && !${field}.disabled && !${content}.inert`);
    assert.equal(await evaluate(`${field}.value`), 'Saved');
  });
});
