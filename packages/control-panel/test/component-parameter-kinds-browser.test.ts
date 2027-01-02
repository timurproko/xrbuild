import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parameterKindsFixture, KINDS } from './component-parameter-kinds.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { runSettingsClient } from './run-settings.client.ts';

const field = (name: string) => `[name="componentSettings.${KINDS}.${name}"]`;

test('the App card draws a library\'s sub-headings, toggles and several-of choices, saves them, follows a several-of in the choice that offers it, and holds next-start settings while the app runs', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    const saved = async (name: string, value: string) => { for (let i = 0; i < 100 && (await f.get()).manifest.componentSettings?.[KINDS]?.[name] !== value; i++) await sleep(50); assert.equal((await f.get()).manifest.componentSettings[KINDS][name], value); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!document.querySelector('#settings [aria-busy="true"]') && !!document.querySelector('${field('quiet')}')`);

    const library = `#component-settings [data-settings-library="${KINDS}"]`;
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${library} [data-settings-heading]')).map(h => h.textContent)`), ['Understanding', 'Performance']);
    // Each sub-heading owns the settings under it, in the order the library declares them.
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${library} .settings-library-group')).map(g => [g.querySelector('[data-settings-heading]')?.textContent, Array.from(g.querySelectorAll('[name^="componentSettings."]')).map(x => x.name.split('.').pop())])`),
      [['Understanding', ['quiet', 'languages', 'spoken', 'microphone']], ['Performance', ['device', 'early']]]);
    // Reported: a line stood above the first sub-heading, under the tabs. Lines only part one sub-heading from the next.
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${library} .settings-library-group')).map(g => getComputedStyle(g).borderTopStyle)`), ['none', 'solid']);
    // The library names its tab itself (Voice Assistant's settings read Voice); the tab is the section's title.
    assert.equal(await evaluate(`document.querySelector('#app-tab-library-bundled-parameter-kinds').textContent`), 'Kinds');
    assert.deepEqual(await evaluate(`[document.querySelector('${field('quiet')}').checked, document.querySelector('${field('early')}').checked]`), [true, false], 'a toggle shows its default');

    await evaluate(`document.querySelector('${field('quiet')}').click()`);
    await saved('quiet', 'off');
    const languages = (chosen: string[]) => evaluate(`(() => { const input = document.querySelector('${field('languages')}'); input.value = ${JSON.stringify(JSON.stringify(chosen))}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await languages(['ru', 'uk']);
    await saved('languages', 'ru|uk');

    // Reported: Spoken language listed every language while Languages had two. It offers the chosen ones and Detect
    // automatically, and goes to Detect automatically when its language is no longer chosen.
    const spoken = `document.querySelector('${field('spoken')}').closest('.dropdown').querySelector('.dropdown-btn')`;
    const options = `[...document.querySelectorAll('.dropdown-list [role=option]')]`;
    const open = async () => { await evaluate(`${spoken}.click()`); await until(`${spoken}.getAttribute('aria-expanded') === 'true'`); };
    await open();
    assert.deepEqual(await evaluate(`${options}.map(o => o.textContent.trim())`), ['Detect automatically', 'Russian', 'Ukrainian']);
    await evaluate(`${options}.find(o => o.textContent.trim() === 'Ukrainian').click()`);
    await saved('spoken', 'uk');
    await languages(['ru']);
    await saved('languages', 'ru');
    await saved('spoken', 'auto');
    await until(`document.querySelector('${field('spoken')}').value === 'auto'`);
    await open();
    assert.deepEqual(await evaluate(`${options}.map(o => o.textContent.trim())`), ['Detect automatically', 'Russian']);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(`${spoken}.getAttribute('aria-expanded') === 'false'`);

    // While the app runs, a setting it reads once at its start is drawn with its value and cannot be changed; the others stay live.
    const runner = f.server.panel.runner as any, idle = runner.state();
    const runState = (state: object) => { runner.s = state; f.server.hub.send('run', state); };
    const locked = (name: string) => `(() => { const e = document.querySelector('${field(name)}'); return e.type === 'checkbox' ? e.disabled : !!e.closest('.dropdown')?.querySelector('.dropdown-btn:disabled'); })()`;
    try {
      runState({ ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() });
      await until(`${locked('device')} && ${locked('early')}`);
      assert.equal(await evaluate(locked('quiet')), false);
      assert.equal(await evaluate(locked('languages')), false);
      assert.equal(await evaluate(`document.querySelector('${field('device')}').value`), 'gpu');
    } finally { runState(idle); }
    await until(`!${locked('device')} && !${locked('early')}`);
  });
});

test('a microphone setting lists System default first, then this computer\'s microphones by their short names, and keeps an unplugged choice shown as not connected', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t), before = await f.get();
  await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...before.manifest, componentSettings: { [KINDS]: { microphone: 'device:Old headset' } } }, mtimeMs: before.manifestMtimeMs });
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    // The browser lists a built-in and a USB microphone, and always the entries that stand for the system's own choice.
    await evaluate(`Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: Object.assign(new EventTarget(), {
      enumerateDevices: async () => [['default', 'Default - Built-in'], ['communications', 'Communications'], ['a', 'Microphone (Built-in Array) (8086:0001)'], ['b', 'Desk USB']].map(([deviceId, label]) => ({ kind: 'audioinput', deviceId, label })),
      getUserMedia: async () => ({ getTracks: () => [] }) }) })`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    const mic = `[name="componentSettings.${KINDS}.microphone"]`;
    const dropdown = `document.querySelector('${mic}').closest('.dropdown')`;
    await until(`!!document.querySelector('${mic}') && !${dropdown}.querySelector('.dropdown-btn:disabled')`);
    await evaluate(`${dropdown}.querySelector('.dropdown-btn').click()`);
    await until(`!!document.querySelector('.dropdown-list [role=option]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o => o.textContent.trim())`), ['System default', 'Built-in Array', 'Desk USB', 'Old headset (not connected)']);
    // The chosen microphone is not among those the browser lists: it stays chosen and is marked, and the app uses the system default.
    assert.equal(await evaluate(`document.querySelector('${mic}').value`), 'device:Old headset');
  });
});

// The browser hides names until the page may use the microphone; each question waits for window.answer(allowed, permission).
const MICROPHONE_QUESTION = `window.micAsks=0;window.micStops=0;window.micState='prompt';let allowed=false;
  window.mics=[['default','Default - Desk USB'],['a','Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)'],['b','Desk USB']];
  const status=Object.defineProperty(new EventTarget(),'state',{get:()=>window.micState}),query=navigator.permissions.query.bind(navigator.permissions);
  Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async d=>d.name==='microphone'?status:query(d)}});
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:Object.assign(new EventTarget(),{
    enumerateDevices:async()=>mics.map(([deviceId,label])=>({kind:'audioinput',deviceId,label:allowed?label:''})),
    getUserMedia:()=>{micAsks++;return new Promise((resolve,reject)=>{window.answer=(yes,state)=>{window.micState=state;if(yes){allowed=true;resolve({getTracks:()=>[{stop(){micStops++}}]});}else reject(new DOMException('Permission denied','NotAllowedError'));};});}})});`;

// Reported: on Headset, Audio showed a warning dot for the microphone chosen on this computer. A headset uses its own
// microphone, so the list shows that and keeps the choice without marking it not connected.
test('on Headset a microphone chosen on this computer is not marked not connected', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t);
  // A packager that declares the WebXR target, which the panel lists as a headset platform.
  const headset = { name: 'headset', label: 'Headset', target: 'webxr', needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('fixture: no build'); } };
  f.server.panel.packagers = { found: [{ dir: f.core, packager: headset as any, run: HEADSET_DECLARATION }], problems: [] };
  const before = await f.get();
  await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...before.manifest, target: 'webxr', platform: 'headset', componentSettings: { [KINDS]: { microphone: 'device:Old headset' } } }, mtimeMs: before.manifestMtimeMs });
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(await evaluate(label)); };
    const mic = `[name="componentSettings.${KINDS}.microphone"]`, label = `document.querySelector('${mic}')?.closest('.dropdown')?.querySelector('.dropdown-btn')?.textContent.trim()`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    // This computer lists its own microphones by name, without the chosen one: on Desktop the choice reads not connected.
    await evaluate(`Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: Object.assign(new EventTarget(), {
      enumerateDevices: async () => [['default', 'Default - Built-in'], ['b', 'Desk USB']].map(([deviceId, label]) => ({ kind: 'audioinput', deviceId, label })),
      getUserMedia: async () => ({ getTracks: () => [] }) }) })`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`${label} === 'Headset microphone'`);
    assert.equal(await evaluate(`document.querySelector('#component-settings').textContent.includes('not connected')`), false);
  });
});

// Reported: the list offered "Show microphone names…" instead of the names. The person's first opening of the list now asks
// the browser, and the open list fills with the names once they allow it; closing the question asks again at the next opening.
test('the first opening of a microphone list asks the browser for names and fills the open list once allowed', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MICROPHONE_QUESTION });
    const mic = `[name="componentSettings.${KINDS}.microphone"]`, button = `document.querySelector('${mic}').closest('.dropdown').querySelector('.dropdown-btn')`;
    const shown = `[...document.querySelectorAll('.dropdown-list [role=option]')].map(o => o.textContent.trim())`;
    const hint = `(${button}.closest('.ds-field-label').querySelector('.ds-help')?.textContent ?? null)`;
    const open = async () => { await evaluate(`${button}.click()`); await until(`${button}.getAttribute('aria-expanded') === 'true'`); };
    const close = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await until(`${button}.getAttribute('aria-expanded') === 'false'`); };
    const load = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('${mic}') && !${button}.disabled`);
    };

    await load();
    assert.equal(await evaluate('micAsks'), 0, 'loading the page never asks');
    await open();
    assert.equal(await evaluate('micAsks'), 1, 'the first opening asks');
    assert.deepEqual(await evaluate(shown), ['System default'], 'while the question waits the list shows System default');
    // Closed without an answer: System default stays usable, a line says why, and the next opening (by keyboard) asks again.
    await evaluate(`answer(false, 'prompt')`);
    await until(`${hint} === 'No names until the microphone is allowed. Open the list to allow it.'`);
    assert.deepEqual(await evaluate(shown), ['System default']);
    await close();
    await evaluate(`${button}.focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await until(`${button}.getAttribute('aria-expanded') === 'true'`);
    assert.equal(await evaluate('micAsks'), 2, 'opening with the keyboard asks as well');
    // Allowed: the list still open fills with the short names, keyboard focus stays in it, and the microphone is released.
    await evaluate(`window.openList = document.querySelector('.dropdown-list'), true`);
    await evaluate(`answer(true, 'granted')`);
    await until(`(${shown}).length === 3`);
    assert.deepEqual(await evaluate(shown), ['System default', 'Elgato Wave:3 MK.2', 'Desk USB']);
    assert.deepEqual(await evaluate(`[document.querySelector('.dropdown-list') === openList, document.activeElement?.closest('.dropdown-list') === openList, micStops, ${hint}]`), [true, true, 1, null]);
    // A pick saves the device itself; the closed dropdown shows its short name.
    const full = 'device:Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)';
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o => o.textContent.trim() === 'Elgato Wave:3 MK.2').click()`);
    for (let i = 0; i < 100 && (await f.get()).manifest.componentSettings?.[KINDS]?.microphone !== full; i++) await sleep(50);
    assert.equal((await f.get()).manifest.componentSettings[KINDS].microphone, full);
    assert.equal(await evaluate(`${button}.textContent.trim()`), 'Elgato Wave:3 MK.2');
    // A later opening shows the whole list at once, with no question.
    await open();
    assert.deepEqual([await evaluate(shown), await evaluate('micAsks')], [['System default', 'Elgato Wave:3 MK.2', 'Desk USB'], 2]);
    // Unplugging the chosen microphone and plugging in another updates the open list; the choice stays, marked not connected.
    await evaluate(`mics = [...mics.filter(([id]) => id !== 'a'), ['c', 'Microphone (Studio Mic)']]; navigator.mediaDevices.dispatchEvent(new Event('devicechange'))`);
    await until(`(${shown}).includes('Studio Mic')`);
    assert.deepEqual([await evaluate(shown), await evaluate(`${button}.getAttribute('aria-expanded')`), await evaluate(`document.querySelector('${mic}').value`)],
      [['System default', 'Desk USB', 'Studio Mic', 'Elgato Wave:3 MK.2 (not connected)'], 'true', full]);
    await close();

    // Refused: the line says how to allow it, and later openings do not ask again.
    const before = await f.get();
    await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...before.manifest, componentSettings: {} }, mtimeMs: before.manifestMtimeMs });
    await load();
    await open();
    await evaluate(`answer(false, 'denied')`);
    await until(`${hint} === 'No names: the microphone is blocked. Allow it from the address bar.'`);
    assert.deepEqual(await evaluate(shown), ['System default']);
    await close();
    await open();
    assert.equal(await evaluate('micAsks'), 1, 'a refused question is not asked again');
  });
});

// Reported: the microphones were not listed and nothing asked for them. Right-clicking the list, or its context-menu key,
// opens a menu with Refresh: while names are hidden it asks the browser, also after the person closed the question, and
// once they show it only reads the list again. After a refusal the browser asks no more, so the line keeps saying how.
test('a microphone list\'s Refresh asks the browser while names are hidden, also after a closed question, and only reads the list again once they show', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MICROPHONE_QUESTION });
    const mic = `[name="componentSettings.${KINDS}.microphone"]`, button = `document.querySelector('${mic}').closest('.dropdown').querySelector('.dropdown-btn')`;
    const menu = `document.querySelector('#audio-input-menu')`, shown = `[...document.querySelectorAll('.dropdown-list [role=option]')].map(o => o.textContent.trim())`;
    const hint = `(${button}.closest('.ds-field-label').querySelector('.ds-help')?.textContent ?? null)`;
    const field = () => evaluate(`[${button}.textContent.trim(), ${button}.disabled]`);
    const key = (key: string, code: string, windowsVirtualKeyCode: number, modifiers = 0) => send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, modifiers });
    const load = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('${mic}') && !${button}.disabled`);
    };
    const refresh = async () => {
      const at = await evaluate(`(async () => { ${button}.scrollIntoView({ block: 'center' }); await new Promise(requestAnimationFrame); const r = ${button}.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'right', clickCount: 1 });
      await until(`!${menu}.hidden`);
      assert.deepEqual(await evaluate(`[${button}.getAttribute('aria-expanded'), [...${menu}.querySelectorAll('[role=menuitem]')].map(item => item.textContent)]`), ['false', ['Refresh']]);
      await evaluate(`${menu}.querySelector('[data-act="refresh-audio-inputs"]').click()`);
      await until(`${menu}.hidden`);
    };
    const open = async () => { await evaluate(`${button}.click()`); await until(`${button}.getAttribute('aria-expanded') === 'true'`); };
    const close = async () => { await key('Escape', 'Escape', 27); await until(`${button}.getAttribute('aria-expanded') === 'false'`); };

    await load();
    await refresh();
    assert.equal(await evaluate('micAsks'), 1, 'Refresh asks while the names are hidden');
    assert.deepEqual(await field(), ['Refreshing', true], 'the list shows Refreshing while the question waits');
    await evaluate(`answer(false, 'prompt')`);
    await until(`${hint} === 'No names until the microphone is allowed. Open the list to allow it.'`);
    assert.deepEqual(await field(), ['System default', false]);
    // The question was closed: Refresh asks again, and Allow fills the list and releases the microphone.
    await refresh();
    assert.equal(await evaluate('micAsks'), 2, 'Refresh asks again after a closed question');
    await evaluate(`answer(true, 'granted')`);
    await until(`!${button}.disabled`);
    await open();
    assert.deepEqual([await evaluate(shown), await evaluate('micStops'), await evaluate(hint)], [['System default', 'Elgato Wave:3 MK.2', 'Desk USB'], 1, null]);
    await close();
    // Names shown: a microphone the browser did not announce is listed after Refresh, with no question.
    await evaluate(`mics = [...mics, ['c', 'Microphone (Studio Mic)']]`);
    await refresh();
    await until(`!${button}.disabled`);
    await open();
    assert.deepEqual([await evaluate(shown), await evaluate('micAsks')], [['System default', 'Elgato Wave:3 MK.2', 'Desk USB', 'Studio Mic'], 2]);
    await close();
    // Shift+F10 on the dropdown opens the same menu on Refresh; Escape closes it and returns to the dropdown.
    await evaluate(`${button}.focus()`);
    await key('F10', 'F10', 121, 8);
    await until(`!${menu}.hidden && document.activeElement === ${menu}.querySelector('[data-act="refresh-audio-inputs"]')`);
    await key('Escape', 'Escape', 27);
    await until(`${menu}.hidden && document.activeElement === ${button}`);

    // Refused: Refresh only reads the list again, and the line about the address bar stays.
    await load();
    await open();
    await evaluate(`answer(false, 'denied')`);
    await until(`${hint} === 'No names: the microphone is blocked. Allow it from the address bar.'`);
    await close();
    await refresh();
    await until(`!${button}.disabled`);
    assert.deepEqual([await evaluate('micAsks'), await evaluate(hint)], [1, 'No names: the microphone is blocked. Allow it from the address bar.']);
  });
});

// Reported: on Headset the Microphone list offered System default alone, which read as if no microphone was found. A
// headset run uses the headset's own microphone, so the list says so, cannot change and has no menu; Desktop keeps the
// computer's choice.
test('on Headset a microphone setting shows the headset\'s own microphone, disabled and without a menu, and keeps the computer\'s choice for Desktop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t), before = await f.get(), full = 'device:Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)';
  f.server.panel.packagers = { found: [{ dir: f.core, packager: { name: 'headset', label: 'Headset', target: 'webxr', standalone: false, needs: { built: true }, identityFields: [], validate: () => [],
    build: async () => { throw new Error('No builds in this fixture'); } } as any, run: HEADSET_DECLARATION }], problems: [] };
  await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...before.manifest, componentSettings: { [KINDS]: { microphone: full } } }, mtimeMs: before.manifestMtimeMs });
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MICROPHONE_QUESTION });
    const mic = `[name="componentSettings.${KINDS}.microphone"]`, button = `document.querySelector('${mic}').closest('.dropdown').querySelector('.dropdown-btn')`;
    const platform = async (choice: string) => {
      await evaluate(`document.querySelector('.platform-options [data-choice="${choice}"]').click()`);
      await until(`!!document.querySelector('.platform-options [data-choice="${choice}"][aria-pressed="true"]')`);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('${mic}') && !!document.querySelector('.platform-options [data-choice="webxr:headset"]')`);
    await platform('webxr:headset');
    await until(`${button}.textContent.trim() === 'Headset microphone'`);
    assert.deepEqual(await evaluate(`[${button}.disabled, document.querySelector('${mic}').value, ${button}.closest('.ds-field-label').querySelector('.ds-help')?.textContent ?? null,
      document.querySelector('#app-tab-library-bundled-parameter-kinds').dataset.dot ?? null, micAsks]`), [true, full, null, null, 0], 'no question, line or warning, and the saved choice stays');
    const at = await evaluate(`(async () => { ${button}.scrollIntoView({ block: 'center' }); await new Promise(requestAnimationFrame); const r = ${button}.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'right', clickCount: 1 });
    await sleep(300);
    assert.equal(await evaluate(`document.querySelector('#audio-input-menu').hidden`), true, 'no Refresh on Headset');
    await platform('host:');
    await until(`${button}.textContent.trim() === 'Elgato Wave:3 MK.2' && !${button}.disabled`);
    assert.equal((await f.get()).manifest.componentSettings[KINDS].microphone, full);
  });
});

// Asked for: in Chrome itself, not a stand-in, the first opening with Desktop and with Browser asks for the microphone and
// the list fills once it is allowed. Each platform gets a Chrome of its own, so its opening is the first. Chrome's fake
// microphone stands for the computer's; headless Chrome answers its own question, and the person's Allow is given as
// Chrome keys it, to the page's origin.
test('in Chrome, the first opening of a microphone list with Desktop and with Browser asks for the microphone and lists it once allowed', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t), origin = new URL(f.server.url).origin;
  for (const [platform, choice, name] of [['desktop', 'host:', 'Desktop'], ['browser', 'webxr:', 'Browser']]) await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    // Counts the page's questions and passes each to Chrome; Browser is offered as on a computer that runs WebXR apps.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.micAsks=0;const ask=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=constraints=>{micAsks++;return ask(constraints);};
      const originalFetch=fetch;window.fetch=async(...args)=>{const response=await originalFetch(...args);if(String(args[0]).endsWith('/api/plugins')&&response.ok){const data=await response.json();return Response.json({...data,standaloneTargets:['webxr']});}return response;};` });
    const mic = `[name="componentSettings.${KINDS}.microphone"]`, button = `document.querySelector('${mic}').closest('.dropdown').querySelector('.dropdown-btn')`;
    const shown = `[...document.querySelectorAll('.dropdown-list [role=option]')].map(o => o.textContent.trim())`;
    await runSettingsClient(f.server.url).platform('launcher', platform);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!document.querySelector('.platform-options [data-choice="${choice}"][aria-pressed="true"]') && !!document.querySelector('${mic}') && !${button}.disabled`);
    assert.deepEqual(await evaluate(`(async () => [(await navigator.permissions.query({ name: 'microphone' })).state,
      (await navigator.mediaDevices.enumerateDevices()).some(device => device.kind === 'audioinput' && device.label), micAsks])()`), ['prompt', false, 0], `${name}: Chrome hides the names and loading asks nothing`);
    await evaluate(`${button}.click()`);
    await until(`micAsks === 1`, `${name}: the first opening asks`);
    await send('Browser.grantPermissions', { origin, permissions: ['audioCapture'] });
    await until(`(${shown}).includes('Fake Audio Input 1')`, `${name}: the open list fills once allowed`);
    assert.deepEqual(await evaluate(shown), ['System default', 'Fake Audio Input 1', 'Fake Audio Input 2'], name);
  }, { fakeMicrophone: true });
});
