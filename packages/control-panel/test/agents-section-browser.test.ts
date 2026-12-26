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
    assert.equal(await evaluate(`document.querySelector('[data-storage-state]').dataset.storageState`), 'signed-out');
    assert.equal(await evaluate(`!!document.querySelector('.plugin-symbol-emoji.ds-glyph-detail')`), true, 'the Agents row draws its glyph with detail');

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
    await evaluate(`document.querySelector('[name="agents-storage"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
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

// Intent: the Agents page follows the panel's settings fields - a dropdown one column wide that names each store in a word
// with its note as the hint below, the account as a status pill beside a normal button, and Add provider one column wide
// with no empty-state line under it.
test('Settings > Agents draws one-column fields, notes as hints and the account as a status pill', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-storage-state]')`);
    const storageField = `document.querySelector('[name="agents-storage"]').closest('.ds-field-label')`;
    const account = () => evaluate(`(() => {
      const row = document.querySelector('[data-storage-state]'), pill = row.querySelector('.state'), field = row.closest('.ds-field-label');
      return { pill: pill.textContent.trim(), tone: pill.classList.contains('ok') ? 'ok' : pill.classList.contains('neutral') ? 'neutral' : [...pill.classList].join(' '),
        buttons: [...row.querySelectorAll('button')].map(b => ({ text: b.textContent.trim(), width: b.getBoundingClientRect().width })),
        hints: [...field.querySelectorAll(':scope > .ds-help')].map(h => h.textContent.trim()) };
    })()`);
    const layout = await evaluate(`(() => {
      const field = ${storageField}, grid = field.parentElement.getBoundingClientRect().width;
      return { grid, storage: field.getBoundingClientRect().width, button: field.querySelector('.dropdown-btn').textContent.trim(),
        hints: [...field.querySelectorAll(':scope > .ds-help')].map(h => h.textContent.trim()),
        add: document.querySelector('[name="agents-add"]').closest('.dropdown').getBoundingClientRect().width,
        text: document.querySelector('[data-agents-section]').textContent };
    })()`);
    assert.ok(layout.storage <= layout.grid / 2, `Store keys in is one column wide (${layout.storage} of ${layout.grid})`);
    assert.equal(layout.button, 'Cloud store', 'the closed dropdown shows the store\'s name only');
    assert.deepEqual(layout.hints, ['Encrypted in your Cloud store account.'], 'the store\'s note is the hint under the dropdown');
    assert.ok(layout.add <= layout.grid / 2, `Add provider is one column wide (${layout.add} of ${layout.grid})`);
    assert.equal(layout.text.includes('No providers yet'), false, 'no empty-state line under Add provider');
    const signedOut = await account();
    assert.deepEqual([signedOut.pill, signedOut.tone, signedOut.hints], ['Not signed in', 'neutral', []]);
    assert.deepEqual(signedOut.buttons.map(b => b.text), ['Sign in to Cloud store']);
    assert.ok(signedOut.buttons[0].width < layout.grid / 2, 'the sign-in button is a normal button, not a full-width bar');

    await evaluate(`${storageField}.querySelector('.dropdown-btn').click()`);
    await wait(`document.querySelectorAll('[role=option]').length === 2`);
    // A label that wraps one letter per line lays its text out on as many lines as it has letters; each text piece is
    // measured alone because an option's icon and label sit at different heights.
    const choices = await evaluate(`[...document.querySelectorAll('[role=option]')].map(o => {
      const walker = document.createTreeWalker(o, NodeFilter.SHOW_TEXT), lines = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) { if (!node.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(node);
        lines.push(new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size); }
      return { text: o.textContent.trim(), lines: Math.max(...lines) }; })`);
    assert.deepEqual(choices, [{ text: 'Cloud store', lines: 1 }, { text: 'This PC', lines: 1 }], 'the open list names each store on one line, without its note');
    await evaluate(`${storageField}.querySelector('.dropdown-btn').click()`);
    await wait(`!document.querySelector('[role=option]')`);

    await evaluate(`[...document.querySelectorAll('[data-agents-storage] button')].find(b => b.textContent.trim() === 'Sign in to Cloud store').click()`);
    await wait(`document.querySelector('[data-storage-state]').dataset.storageState === 'ready'`);
    const signedIn = await account();
    assert.deepEqual([signedIn.pill, signedIn.tone, signedIn.hints, signedIn.buttons.map(b => b.text)], ['Signed in', 'ok', ['owner@example.test'], ['Sign out']]);
  });
});

// Intent: the standing direction to build panel UI from the patterns it already has, and the ask to go over the whole
// Agents page against them. A provider is a settings section like a publish destination: flush with the card's other
// sections under a divider, with no box of its own, and its fields show while its switch is on.
test('An added provider is a settings section whose fields show while its switch is on', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-storage-state]')`);
    await evaluate(`document.querySelector('[aria-label="Add provider"]').click()`);
    const exampleAi = `[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Example AI'))`;
    await wait(`!!${exampleAi}`);
    await evaluate(`${exampleAi}.click()`);
    await wait(`!!document.querySelector('[data-agents-key="example-ai"]')`);
    const shape = await evaluate(`(() => {
      const box = element => { const r = element.getBoundingClientRect(), s = getComputedStyle(element); return { left: Math.round(r.left), width: Math.round(r.width), sides: [s.borderLeftWidth, s.borderRightWidth, s.borderBottomWidth], top: s.borderTopWidth, inset: s.paddingLeft }; };
      const provider = document.querySelector('[data-agents-provider="example-ai"]'), storage = document.querySelector('[name="agents-storage"]').closest('section');
      return { provider: box(provider), storage: box(storage), heading: provider.querySelector('h2').textContent, chip: provider.querySelector('.state').textContent,
        remove: [...provider.querySelectorAll('button[aria-label]')].map(b => b.getAttribute('aria-label')) };
    })()`);
    assert.deepEqual([shape.provider.left, shape.provider.width], [shape.storage.left, shape.storage.width], 'the provider section is as wide as Key storage and starts at the same edge');
    assert.deepEqual([shape.provider.sides, shape.provider.inset], [['0px', '0px', '0px'], '0px'], 'it has no box of its own');
    assert.equal(shape.provider.top, '1px', 'a divider separates it from the section above');
    assert.deepEqual([shape.heading, shape.chip, shape.remove], ['Example AI', 'Not configured', ['Remove Example AI']]);

    await evaluate(`document.querySelector('[data-agents-provider="example-ai"] input[role=switch]').click()`);
    await wait(`!document.querySelector('[data-agents-key="example-ai"]')`);
    assert.deepEqual(await evaluate(`window.__calls.filter(c => c.action === 'provider/update').map(c => c.body)`), [{ id: 'example-ai', enabled: false }]);
    assert.deepEqual(await evaluate(`(() => { const provider = document.querySelector('[data-agents-provider="example-ai"]'); return [provider.querySelector('h2').textContent, !!provider.querySelector('.state')]; })()`),
      ['Example AI', false], 'switched off, the section keeps its name and drops its chip and fields');
  });
});

// Intent: the task's direction on stable UI - while data loads the normal controls stay drawn, only the affected ones are
// disabled and say Refreshing; no loading text or placeholder stands in for them.
test('While its first answer is on the way the page draws its dropdowns, disabled, saying Refreshing', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__holdState = new Promise(resolve => { window.__releaseState = resolve; });' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-section]') && window.__calls.some(c => c.action === 'state')`);
    const dropdowns = `['agents-storage', 'agents-add'].map(name => { const button = document.querySelector('[data-agents-section] [name="' + name + '"]').closest('.dropdown').querySelector('.dropdown-btn'); return [button.textContent.trim(), button.disabled]; })`;
    assert.deepEqual(await evaluate(dropdowns), [['Refreshing', true], ['Refreshing', true]]);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-agents-section] h2')].map(h => h.textContent)`), ['Key storage', 'Providers'], 'the sections are in place');
    assert.equal(await evaluate(`/Loading|Reading/i.test(document.querySelector('[data-agents-section]').textContent)`), false, 'no loading line stands in for the fields');
    await evaluate(`window.__releaseState()`);
    await wait(`!document.querySelector('[data-agents-section] .dropdown-btn[disabled]')`);
    assert.deepEqual(await evaluate(dropdowns), [['Cloud store', false], ['Add provider', false]], 'the answer fills the same controls in');
  });
});

// Intent: a bug this change fixes - with a key saved, several models listed and none chosen, the Default model dropdown
// drew an empty button. A provider that listed no model keeps the same words.
test('A provider with a saved key and no model chosen says Choose a model', options, async t => {
  const server = await fixture(t);
  for (const listed of [['model-a', 'model-b'], []]) await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__seedSavedKey = true; window.__seedModels = ${JSON.stringify(listed)};` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-provider="example-ai"] [name="defaultModel"]')`);
    assert.equal(await evaluate(`document.querySelector('[name="defaultModel"]').closest('.dropdown').querySelector('.dropdown-btn').textContent.trim()`), 'Choose a model', `with ${listed.length} models listed`);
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
    await evaluate(`document.querySelector('[name="agents-storage"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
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
    assert.equal(await evaluate(`document.querySelector('[name="ai-provider"]').closest('.ds-field, div').textContent.includes('Choose')`), true, 'the empty provider is labelled Choose');
  });
});

// Intent: the AI tab flickered without pause. Every Apps page redraw made the Settings card again, and the tab showed a
// Loading line until its own read answered. It keeps its controls and values through redraws and changes only when its
// answer does; before its first answer it shows the same controls, disabled, with Refreshing in its dropdowns. Asked with
// the fix: Tokens per call and Calls per minute form one compact group, and the note is one sentence without a link.
// Asked later: with a provider ready the tab shows no note; the sentence about using your own key is gone.
// Asked later: with no provider ready the tab is one Not configured row with a small Configure button that opens the Agents
// plugin, and none of its controls. The panel keeps its UI whole while it reloads: an answer read while its plugin services
// are away says nothing of the providers, and the tab keeps what it knew.
const dropdown = (name: string) => `document.querySelector('[name="${name}"]').closest('.dropdown').querySelector('.dropdown-btn')`;

test('The AI tab keeps its controls through Apps page redraws, also ones read while plugin services are away, and changes only when its answer does: with no provider ready it is the Not configured row alone', options, async t => {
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
    // Two of the redraws read while the panel's plugin services are away.
    for (let count = 0; count < 5; count++) { await evaluate(`window.__aiServicesAway = ${count === 2 || count === 3}`); await redraw(); }
    assert.ok(await evaluate(`window.__aiAwayAnswers`) >= 1, 'a redraw read its answer while plugin services were away');
    // The last redraw reads an answer that did change. Reads answer in order, so once it shows, every earlier read has too.
    await evaluate(`window.__aiNoKey = true`);
    await redraw();
    await wait(`!!document.querySelector('#app-section-ai .settings-ai-unconfigured')`);
    const changed = await evaluate(`document.querySelector('#app-section-ai').textContent`);
    const seen: string[] = await evaluate(`window.__aiSeen`);
    assert.deepEqual([...new Set(seen)], [steady, changed], 'the AI controls showed nothing else before the answer changed');
    assert.ok(seen.filter(text => text === steady).length >= 6, 'each redraw made the card again and drew the same AI controls');
    assert.equal(changed, 'Not configuredConfigure', 'with no provider ready the tab is the Not configured row and its Configure button, and nothing else');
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
      oneGroup: new Set([...document.querySelectorAll('#app-section-ai input[type=number]')].map(input => input.closest('.ds-compact-fields'))).size === 1 && !!document.querySelector('#app-section-ai .ds-compact-fields input[type=number]'),
      row: !!document.querySelector('#app-section-ai .settings-ai-unconfigured'),
    })`;
    assert.deepEqual(await evaluate(shown), {
      loading: false, allow: true, provider: ['Refreshing', true], model: ['Refreshing', true],
      numbers: [['ai-max-tokens', '2048', true], ['ai-calls-per-minute', '10', true]], oneGroup: true, row: false,
    });
    await evaluate(`window.releaseAiReads()`);
    await wait(`!document.querySelector('[name="ai-enabled"]').disabled`);
    assert.deepEqual(await evaluate(shown), {
      loading: false, allow: false, provider: ['Choose', false], model: ['Provider default (model-a)', true],
      numbers: [['ai-max-tokens', '2048', false], ['ai-calls-per-minute', '10', false]], oneGroup: true, row: false,
    });
  });
});

// Intent: the panel never replaces its controls while something is wrong, and the AI tab's messages line up with its fields
// (they sat in one column of the field grid, the error indented by the card's padding).
test('A refused read keeps the AI controls and shows the reason under them, as wide as the fields, until a read succeeds; then no note follows the fields while a provider is ready, and with no provider ready the tab is one Not configured row with a small Configure button and none of the AI controls', options, async t => {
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
      row: !!document.querySelector('#app-section-ai .settings-ai-unconfigured'),
      controls: ['ai-enabled', 'ai-provider', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'].map(name => document.querySelector('#app-section-ai [name="' + name + '"]') ? name : null),
      allowDisabled: document.querySelector('[name="ai-enabled"]').disabled })`;
    assert.deepEqual(await evaluate(shown), {
      alert: 'The app\'s AI settings cannot be read; review config/projects/sample/run-ai.json.', alertPlace: [0, 0], row: false,
      controls: ['ai-enabled', 'ai-provider', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'], allowDisabled: true,
    });
    // The next redraw reads again; this time the read succeeds. A redraw sent before the page's event stream opens never reaches it.
    await evaluate(`window.__aiReadRefused = false`);
    for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(20);
    server.hub.send('hands-in-use', { handsInUse: [] });
    await wait(`!document.querySelector('#app-section-ai [role="alert"]')`);
    assert.deepEqual(await evaluate(shown), {
      alert: null, alertPlace: null, row: false,
      controls: ['ai-enabled', 'ai-provider', 'ai-model', 'ai-max-tokens', 'ai-calls-per-minute'], allowDisabled: false,
    });
    // With no provider ready the tab is one row: its words, its one small button, and none of the AI controls.
    await evaluate(`window.__aiNoKey = true`);
    server.hub.send('hands-in-use', { handsInUse: [] });
    await wait(`!!document.querySelector('#app-section-ai .settings-ai-unconfigured')`);
    assert.deepEqual(await evaluate(`({
      rows: [...document.querySelectorAll('#app-section-ai .item')].map(row => [row.querySelector('.title').textContent, [...row.querySelectorAll('button')].map(button => [button.textContent, button.classList.contains('small')])]),
      controls: document.querySelectorAll('#app-section-ai input, #app-section-ai select, #app-section-ai .dropdown-btn').length,
      alert: document.querySelector('#app-section-ai [role="alert"]')?.textContent ?? null,
      text: document.querySelector('#app-section-ai').textContent,
    })`), { rows: [['Not configured', [['Configure', true]]]], controls: 0, alert: null, text: 'Not configuredConfigure' });
  });
});

// Intent, the owner's ask: with no provider ready, Configure takes the person to the Agents plugin.
test('Configure on the Not configured row opens the Plugins page with the Agents plugin selected', options, async t => {
  const server = await fixture(t);
  const plugins: Array<{ id: string; key: string }> = (await (await fetch(new URL('/api/plugins/manage', server.url))).json()).plugins;
  const agents = plugins.find(plugin => plugin.key === 'bundled:agents')!.id, other = plugins.find(plugin => plugin.key !== 'bundled:agents')!.id;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aiNoKey = true;` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    // Another plugin is the one last opened on the Plugins page, so only Configure can select Agents.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.applicationTab','ai');localStorage.setItem('panel.managedPlugin',${JSON.stringify(other)});` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('#app-section-ai [data-ai-configure]')`);
    await evaluate(`document.querySelector('#app-section-ai [data-ai-configure]').click()`);
    await wait(`!document.querySelector('#plugins-manager').hidden && !!document.querySelector('#plugin-detail [data-agents-section]')`);
    assert.deepEqual(await evaluate(`[location.pathname, document.querySelector('#plugins-manager [aria-current="true"]').dataset.plugin, document.querySelector('#dashboard').hidden]`), ['/plugins/', agents, true]);
  });
});

test('The AI tab limits match the contract', () => {
  assert.deepEqual(PAGE_LIMITS, APP_AI_LIMITS);
  assert.equal(PAGE_DEFAULTS.maxTokens, APP_AI_DEFAULTS.maxTokens);
  assert.equal(PAGE_DEFAULTS.callsPerMinute, APP_AI_DEFAULTS.callsPerMinute);
});
