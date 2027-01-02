import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parameterKindsFixture, KINDS } from './component-parameter-kinds.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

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

// Reported: on Headset, Audio showed a warning dot for the microphone chosen on this computer. A headset uses its own
// microphone, so the choice stays without being marked not connected.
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
    await until(`${label} === 'Old headset'`);
    assert.equal(await evaluate(`document.querySelector('#component-settings').textContent.includes('not connected')`), false);
  });
});

// Reported: the list offered "Show microphone names…" instead of the names. The person's first opening of the list now asks
// the browser, and the open list fills with the names once they allow it; closing the question asks again at the next opening.
test('the first opening of a microphone list asks the browser for names and fills the open list once allowed', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    // The browser hides names until the page may use the microphone; each question waits for window.answer(allowed, permission).
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.micAsks=0;window.micStops=0;window.micState='prompt';let allowed=false;
      window.mics=[['default','Default - Desk USB'],['a','Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)'],['b','Desk USB']];
      const status=Object.defineProperty(new EventTarget(),'state',{get:()=>window.micState}),query=navigator.permissions.query.bind(navigator.permissions);
      Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async d=>d.name==='microphone'?status:query(d)}});
      Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:Object.assign(new EventTarget(),{
        enumerateDevices:async()=>mics.map(([deviceId,label])=>({kind:'audioinput',deviceId,label:allowed?label:''})),
        getUserMedia:()=>{micAsks++;return new Promise((resolve,reject)=>{window.answer=(yes,state)=>{window.micState=state;if(yes){allowed=true;resolve({getTracks:()=>[{stop(){micStops++}}]});}else reject(new DOMException('Permission denied','NotAllowedError'));};});}})});` });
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
