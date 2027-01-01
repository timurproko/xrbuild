import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parameterKindsFixture, KINDS } from './component-parameter-kinds.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const field = (name: string) => `[name="componentSettings.${KINDS}.${name}"]`;

test('the App card draws a library\'s sub-headings, toggles and several-of choices, saves them, and holds next-start settings while the app runs', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    const saved = async (name: string, value: string) => { for (let i = 0; i < 100 && (await f.get()).manifest.componentSettings?.[KINDS]?.[name] !== value; i++) await sleep(50); assert.equal((await f.get()).manifest.componentSettings[KINDS][name], value); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!document.querySelector('#settings [aria-busy="true"]') && !!document.querySelector('${field('quiet')}')`);

    const library = `#component-settings [data-settings-library="${KINDS}"]`;
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${library} [data-settings-heading]')).map(h => h.textContent)`), ['Understanding', 'Performance']);
    // Each sub-heading owns the settings under it, in the order the library declares them.
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${library} .settings-library-group')).map(g => [g.querySelector('[data-settings-heading]')?.textContent, Array.from(g.querySelectorAll('[name^="componentSettings."]')).map(x => x.name.split('.').pop())])`),
      [['Understanding', ['quiet', 'languages', 'microphone']], ['Performance', ['device', 'early']]]);
    // Reported: a line stood above the first sub-heading, under the tabs. Lines only part one sub-heading from the next.
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${library} .settings-library-group')).map(g => getComputedStyle(g).borderTopStyle)`), ['none', 'solid']);
    // The library names its tab itself (Voice Assistant's settings read Voice); the tab is the section's title.
    assert.equal(await evaluate(`document.querySelector('#app-tab-library-bundled-parameter-kinds').textContent`), 'Kinds');
    assert.deepEqual(await evaluate(`[document.querySelector('${field('quiet')}').checked, document.querySelector('${field('early')}').checked]`), [true, false], 'a toggle shows its default');

    await evaluate(`document.querySelector('${field('quiet')}').click()`);
    await saved('quiet', 'off');
    await evaluate(`(() => { const input = document.querySelector('${field('languages')}'); input.value = JSON.stringify(['ru', 'uk']); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await saved('languages', 'ru|uk');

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

test('a microphone setting lists System default first, then this computer\'s microphones by name, and keeps an unplugged choice shown as not connected', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await parameterKindsFixture(t), before = await f.get();
  await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...before.manifest, componentSettings: { [KINDS]: { microphone: 'device:Old headset' } } }, mtimeMs: before.manifestMtimeMs });
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    // The browser lists a built-in and a USB microphone, and always the entries that stand for the system's own choice.
    await evaluate(`Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: Object.assign(new EventTarget(), {
      enumerateDevices: async () => [['default', 'Default - Built-in'], ['communications', 'Communications'], ['a', 'Built-in microphone'], ['b', 'Desk USB']].map(([deviceId, label]) => ({ kind: 'audioinput', deviceId, label })),
      getUserMedia: async () => ({ getTracks: () => [] }) }) })`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    const mic = `[name="componentSettings.${KINDS}.microphone"]`;
    const dropdown = `document.querySelector('${mic}').closest('.dropdown')`;
    await until(`!!document.querySelector('${mic}') && !${dropdown}.querySelector('.dropdown-btn:disabled')`);
    await evaluate(`${dropdown}.querySelector('.dropdown-btn').click()`);
    await until(`!!document.querySelector('.dropdown-list [role=option]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o => o.textContent.trim())`), ['System default', 'Built-in microphone', 'Desk USB', 'Old headset (not connected)']);
    // The chosen microphone is not among those the browser lists: it stays chosen and is marked, and the app uses the system default.
    assert.equal(await evaluate(`document.querySelector('${mic}').value`), 'device:Old headset');
  });
});
