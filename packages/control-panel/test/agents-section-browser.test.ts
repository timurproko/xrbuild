import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from '../src/agents-contract.ts';
import { APP_AI_DEFAULTS as PAGE_DEFAULTS, APP_AI_LIMITS as PAGE_LIMITS } from '../ui/features/settings/sections/ai-limits.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { STUB } from './agents-stub.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';


async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'agents-section' });
  const workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host' }));
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return server;
}

// Intent: Settings > Agents saves a key only once its provider accepts it and never keeps it in the page; each app's AI tab saves on change.
const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 };

test('Settings > Agents adds a provider and saves a key only once the provider accepts it', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-empty]')`), true, 'no provider yet');
    assert.equal(await evaluate(`document.querySelector('[data-storage-state]').dataset.storageState`), 'signed-out');
    assert.equal(await evaluate(`!!document.querySelector('.plugin-symbol-emoji.xrb-glyph-detail')`), true, 'the Agents row draws its glyph with detail');

    await evaluate(`[...document.querySelectorAll('[data-agents-storage] button')].find(b => b.textContent.trim() === 'Sign in to Cloud store').click()`);
    await wait(`document.querySelector('[data-storage-state]').dataset.storageState === 'ready'`);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click()`);
    const exampleAi = `[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Example AI'))`;
    await wait(`!!${exampleAi}`);
    await evaluate(`${exampleAi}.click()`);
    await wait(`!!document.querySelector('[data-agents-provider="example-ai"]')`);
    assert.equal(await evaluate(`document.querySelector('[data-agents-key="example-ai"]').dataset.keyState`), 'none');

    await evaluate(`[...document.querySelectorAll('[data-agents-key="example-ai"] button')].find(b => b.textContent.trim() === 'Add key').click()`);
    await wait(`!!document.querySelector('dialog[open][data-agents-key-dialog="example-ai"]')`);
    const submit = async (key: string) => {
      await evaluate(`(() => { const input = document.querySelector('.agents-key-input input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, ${JSON.stringify(key)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.includes('Test and save')).click()`);
    };
    await submit('sk-bad-0000');
    await wait(`/rejected this key/.test(document.querySelector('dialog[open]')?.textContent ?? '')`);
    assert.equal(await evaluate(`document.querySelector('[data-agents-key="example-ai"]').dataset.keyState`), 'none', 'a rejected key is not saved');
    await submit('sk-good-1234');
    await wait(`!document.querySelector('dialog[open]')`);
    assert.equal(await evaluate(`document.querySelector('[data-agents-key="example-ai"]').dataset.keyState`), 'saved');
    assert.equal(await evaluate(`document.documentElement.outerHTML.includes('sk-good-1234') || JSON.stringify(localStorage).includes('sk-good') || [...document.querySelectorAll('input')].some(i => i.value.includes('sk-good'))`), false, 'the typed key is not left in the page or storage');
    // Leaving a store that cannot hand keys back asks first and sends nothing until confirmed.
    await evaluate(`document.querySelector('[name="agents-storage"], [data-agents-storage-select] button, .agents-section .xrb-select button')?.click()`);
    await wait(`[...document.querySelectorAll('[role=option]')].some(o => o.textContent.includes('This PC'))`);
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('This PC')).click()`);
    await wait(`!!document.querySelector('dialog.ask[open]')`);
    assert.equal(await evaluate(`window.__calls.some(c => c.action === 'storage/select')`), false, 'nothing is sent before the person confirms');
    assert.equal(await evaluate(`document.querySelector('dialog.ask[open]').textContent.includes('Leaving Cloud store removes your saved keys from its account.')`), true, 'the confirm shows the plugin\'s own words');
    await evaluate(`[...document.querySelectorAll('dialog.ask button')].find(b => b.textContent === 'Keep').click()`);
    const calls = await evaluate(`window.__calls.filter(c => c.action === 'key/save')`);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call: { url: string }) => !call.url.includes('sk-')), 'a key travels in a body, never a URL');
  });
});

test('Leaving a signed-out store that holds keys removes nothing, so it switches without asking', options, async t => {
  // Intent: the confirm comes from the plugin's `leaving` answer, not from guessing at the sign-in button.
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__seedSavedKey = true;' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-key="example-ai"]')`);
    await evaluate(`document.querySelector('[name="agents-storage"], [data-agents-storage-select] button, .agents-section .xrb-select button')?.click()`);
    await wait(`[...document.querySelectorAll('[role=option]')].some(o => o.textContent.includes('This PC'))`);
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('This PC')).click()`);
    await wait(`window.__calls.some(c => c.action === 'storage/select')`);
    assert.equal(await evaluate(`!!document.querySelector('dialog.ask[open]')`), false, 'no confirm when nothing is removed');
  });
});

// Intent: the AI settings belong to the app, not to the shared Runtime settings that Run presets keep and apply.
test('Each app\'s App card has an AI tab, outside the Runtime card, that saves on change', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('[data-ai-section]:not([aria-busy])')`);
    assert.deepEqual(await evaluate(`['.app-settings-card', '.component-settings-card'].map(card => !!document.querySelector(card + ' [data-ai-section]'))`), [true, false], 'AI is in the App card only');
    assert.equal(await evaluate(`document.querySelector('[name="ai-enabled"]').checked`), false, 'AI is off by default');
    await evaluate(`document.querySelector('[name="ai-enabled"]').click()`);
    await wait(`window.__calls.some(c => c.action === 'ai/put')`);
    const put = await evaluate(`window.__calls.find(c => c.action === 'ai/put').body`);
    assert.deepEqual(put, { settings: { enabled: true, provider: '', model: '', maxTokens: 2048, callsPerMinute: 10 }, revision: 1 });
    assert.equal(await evaluate(`document.querySelector('[name="ai-provider"]').closest('.xrb-field, div').textContent.includes('Choose')`), true, 'the empty provider is labelled Choose');
  });
});

// Intent: the AI tab flickered without pause. Every Apps page redraw made the Settings card again, and the tab showed a
// Loading line until its own read answered. It keeps its controls and values through redraws and changes only when its
// answer does; before its first answer it shows the same controls, disabled, with Refreshing in its dropdowns. Asked with
// the fix: Tokens per call and Calls per minute form one compact group, and the note is one sentence without a link.
const dropdown = (name: string) => `document.querySelector('[name="${name}"]').closest('.dropdown').querySelector('.dropdown-btn')`;

test('The AI tab keeps its controls through Apps page redraws and changes only when its answer does', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('[data-ai-section]:not([aria-busy])')`);
    const steady = await evaluate(`document.querySelector('#app-section-ai').textContent`);
    // The host outlives every redraw: each change under it records what the AI panel showed then.
    await evaluate(`(() => {
      window.__aiSeen = [];
      new MutationObserver(() => { window.__aiSeen.push(document.querySelector('#app-section-ai')?.textContent ?? '(no AI panel)'); })
        .observe(document.querySelector('.settings-host'), { subtree: true, childList: true, characterData: true });
    })()`);
    const redraw = async () => {
      await evaluate(`document.querySelector('#component-settings').dataset.drawnBefore = ''`);
      server.hub.send('hands-in-use', { handsInUse: [] });
      await wait(`!document.querySelector('#component-settings').hasAttribute('data-drawn-before')`);
    };
    for (let count = 0; count < 5; count++) await redraw();
    // The last redraw reads an answer that did change. Reads answer in order, so once it shows, every earlier read has too.
    await evaluate(`window.__aiNoKey = true`);
    await redraw();
    await wait(`document.querySelector('.settings-ai-note').textContent === 'No AI provider is ready; add a key in Settings > Agents.'`);
    const changed = await evaluate(`document.querySelector('#app-section-ai').textContent`);
    const seen: string[] = await evaluate(`window.__aiSeen`);
    assert.deepEqual([...new Set(seen)], [steady, changed], 'the AI controls showed nothing else before the answer changed');
    assert.ok(seen.filter(text => text === steady).length >= 6, 'each redraw made the card again and drew the same AI controls');
    assert.equal(await evaluate(`document.querySelector('[name="ai-enabled"]').disabled`), true, 'with no provider ready, AI cannot be switched on');
  });
});

test('Before its first answer the AI tab shows its controls disabled, with Refreshing in its dropdowns', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__holdAiReads = new Promise(resolve => { window.releaseAiReads = resolve; });` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('#app-section-ai')`);
    const shown = `({
      loading: document.querySelector('#app-section-ai').textContent.includes('Loading'),
      allow: document.querySelector('[name="ai-enabled"]')?.disabled,
      provider: [${dropdown('ai-provider')}.textContent, ${dropdown('ai-provider')}.disabled],
      model: [${dropdown('ai-model')}.textContent, ${dropdown('ai-model')}.disabled],
      numbers: [...document.querySelectorAll('#app-section-ai input[type=number]')].map(input => [input.name, input.value, input.disabled]),
      oneGroup: new Set([...document.querySelectorAll('#app-section-ai input[type=number]')].map(input => input.closest('.xrb-compact-fields'))).size === 1 && !!document.querySelector('#app-section-ai .xrb-compact-fields input[type=number]'),
      note: document.querySelector('.settings-ai-note')?.innerHTML ?? null,
    })`;
    assert.deepEqual(await evaluate(shown), {
      loading: false, allow: true, provider: ['Refreshing', true], model: ['Refreshing', true],
      numbers: [['ai-max-tokens', '2048', true], ['ai-calls-per-minute', '10', true]], oneGroup: true, note: null,
    });
    await evaluate(`window.releaseAiReads()`);
    await wait(`!document.querySelector('[name="ai-enabled"]').disabled`);
    assert.deepEqual(await evaluate(shown), {
      loading: false, allow: false, provider: ['Choose', false], model: ['Provider default (model-a)', true],
      numbers: [['ai-max-tokens', '2048', false], ['ai-calls-per-minute', '10', false]], oneGroup: true, note: 'Calls use your own key through the provider you chose.',
    });
  });
});

// Intent: the panel never replaces its controls while something is wrong, and the AI tab's messages line up with its fields
// (they sat in one column of the field grid, the error indented by the card's padding).
test('A refused read keeps the AI controls and shows the reason under them, as wide as the fields, until a read succeeds', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiReadRefused = true;` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('#app-section-ai [role="alert"]')`);
    // Each message's left edge and width against the field grid's, in whole pixels.
    const placed = (selector: string) => `(() => { const grid = document.querySelector('#app-section-ai .settings-grid').getBoundingClientRect(), box = document.querySelector('#app-section-ai ${selector}')?.getBoundingClientRect();
      return box ? [Math.round(box.left - grid.left), Math.round(box.width - grid.width)] : null; })()`;
    const shown = `({ alert: document.querySelector('#app-section-ai [role="alert"]')?.textContent ?? null, alertPlace: ${placed('[role="alert"]')},
      note: document.querySelector('.settings-ai-note')?.textContent ?? null, notePlace: ${placed('.settings-ai-note')},
      controls: ['ai-enabled', 'ai-provider', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'].map(name => document.querySelector('#app-section-ai [name="' + name + '"]') ? name : null),
      allowDisabled: document.querySelector('[name="ai-enabled"]').disabled })`;
    assert.deepEqual(await evaluate(shown), {
      alert: 'The app\'s AI settings cannot be read; review config/projects/sample/run-ai.json.', alertPlace: [0, 0], note: null, notePlace: null,
      controls: ['ai-enabled', 'ai-provider', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'], allowDisabled: true,
    });
    // The next redraw reads again; this time the read succeeds. A redraw sent before the page's event stream opens never reaches it.
    await evaluate(`window.__aiReadRefused = false`);
    for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
    server.hub.send('hands-in-use', { handsInUse: [] });
    await wait(`!!document.querySelector('.settings-ai-note')`);
    assert.deepEqual(await evaluate(shown), {
      alert: null, alertPlace: null, note: 'Calls use your own key through the provider you chose.', notePlace: [0, 0],
      controls: ['ai-enabled', 'ai-provider', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'], allowDisabled: false,
    });
  });
});

test('The AI tab limits match the contract', () => {
  assert.deepEqual(PAGE_LIMITS, APP_AI_LIMITS);
  assert.equal(PAGE_DEFAULTS.maxTokens, APP_AI_DEFAULTS.maxTokens);
  assert.equal(PAGE_DEFAULTS.callsPerMinute, APP_AI_DEFAULTS.callsPerMinute);
});
