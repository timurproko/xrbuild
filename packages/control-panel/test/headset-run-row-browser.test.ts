// The Headset Run row keeps its Quest status badge and uses a connection dropdown beside Dev server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';
import { FOREIGN_RUNTIME, HeadsetLink } from '../src/headset-adb.ts';
import { HEADSET_USB_ABSENT, HEADSET_WIFI_WAITING } from '../ui/shared/models/headset-notices.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in this fixture'); } });

// The status after the Headset tab as the person reads it: its words, its badge tone and what pointing at it says.
const STATUS = `(() => { const badge = document.querySelector('[data-headset-status]'); return badge && {
  text: badge.textContent, tone: ['neutral', 'ok', 'busy'].filter(tone => badge.classList.contains('state') && badge.classList.contains(tone)).join(),
  hint: badge.getAttribute('data-ds-tooltip-title') }; })()`;

test('Headset Run accents either connection choice and keeps its Quest status badge', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  panel.packagers = { found: [packager('headset', 'Headset', true), packager('station', 'Station')].map(p => ({ dir: f.core, packager: p as any, ...(p.name === 'headset' ? { run: HEADSET_DECLARATION } : {}) })), problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await runSettingsClient(f.server.url).platform('launcher', 'headset');
  // No Quest on the cable yet.
  const adb = new StandInAdb(), wifiAddress = { value: null as string | null };
  adb.quest.cable = null;
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, hold: adb.hold, settleMs: 0, wifi: { read: async () => wifiAddress.value, write: async address => { wifiAddress.value = address; } } });

  const readStatus = panel.headsetStatus.bind(panel);
  const first = Promise.withResolvers<void>(), wifi = Promise.withResolvers<void>();
  panel.headsetStatus = async (connection: string) => {
    await (connection === 'wifi' ? wifi : first).promise;
    return readStatus(connection);
  };
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    // The spinner turns unless the computer asks for reduced motion, as hosted test machines do.
    const motion = (value: string) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await motion('no-preference');
    // The page reads the Quest every three seconds and the panel keeps a reading for one.
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 240; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${JSON.stringify(await evaluate(STATUS))}`); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('body[data-panel-loaded] [data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`document.querySelector('.platform-options [data-choice="webxr:headset"]')?.getAttribute('aria-pressed') === 'true'`, 'Run is on Headset');

    // Asked for: while the status is read, a spinner stands in the Quest connection's chevron and no Refreshing pill shows
    // beside Platform; screen readers still hear Refreshing. It answers the connection dropdown's width.
    const connection = `document.querySelector('#act-wifi').closest('.dropdown')`;
    const refreshing = async () => {
      await until(`${connection}?.getAttribute('aria-busy') === 'true'`, 'the connection dropdown reads the status');
      assert.deepEqual(await evaluate(`[${STATUS}, document.querySelector('.platform-line [role="status"]').textContent,
        getComputedStyle(${connection}.querySelector('.dropdown-btn'), '::before').animationName, getComputedStyle(${connection}.querySelector('.dropdown-btn'), '::after').visibility]`),
        [null, 'Refreshing', 'ds-spin', 'hidden']);
      assert.equal(await evaluate(`document.querySelector('#run-dock button').disabled`), true);
      assert.equal(await evaluate(`!!document.querySelector('[data-headset-runtime], [data-headset-runtime-offer]')`), false);
      return evaluate(`getComputedStyle(${connection}.querySelector('.dropdown-btn')).width`);
    };
    try { await refreshing(); } finally { first.resolve(); }
    await until(`${STATUS}?.hint === 'Refresh USB connection'`, 'the status names the missing Quest');
    assert.deepEqual(await evaluate(STATUS), { text: 'Disconnected', tone: 'neutral', hint: 'Refresh USB connection' });
    // The approved recovery pill stays retryable when a fresh USB inventory is still empty, and says what Windows sees.
    panel.questUsb = async () => ({ entries: [] });
    // The captain's ask: "when i click disconnected the icon lets animate but label stay disconnected". While the press
    // refreshes, only the icon spins: the badge keeps its words and width, and a screen reader hears it refreshing.
    const badge = `(() => { const b = document.querySelector('[data-headset-status]'); return { text: b.textContent, width: b.getBoundingClientRect().width, label: b.getAttribute('aria-label') }; })()`;
    const idle = await evaluate(badge) as { width: number }, held = Promise.withResolvers<void>(), unheld = panel.headsetStatus;
    panel.headsetStatus = async (...args: unknown[]) => { await held.promise; return unheld(...args); };
    await evaluate(`document.querySelector('[data-headset-status]').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: String.fromCharCode(13) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    try {
      await until(`document.querySelector('[data-headset-status]')?.getAttribute('aria-busy') === 'true'`, 'the press refreshes');
      assert.deepEqual(await evaluate(badge), { text: 'Disconnected', width: idle.width, label: 'Disconnected. Refreshing USB connection' });
    } finally { held.resolve(); panel.headsetStatus = unheld; }
    await until(`document.querySelector('[data-headset-problem]')?.textContent.includes(${JSON.stringify(HEADSET_USB_ABSENT)})`);
    assert.equal(await evaluate(`document.activeElement === document.querySelector('[data-headset-status]')`), true);
    assert.equal(await evaluate(`document.querySelector('[data-headset-status]').getAttribute('aria-label')`), 'Disconnected. Refresh USB connection');
    const badgeGap = `document.querySelector('[data-headset-status]').getBoundingClientRect().left - document.querySelector('.platform-options').getBoundingClientRect().right`;
    assert.equal(await evaluate(badgeGap), 16, 'the disconnected badge uses the same horizontal gap as a field with status');

    // With no Quest there is nothing to install on: the panel may know the runtime is missing, but the page offers nothing.
    const gated = panel.headsetStatus.bind(panel);
    let readsWithoutQuest = 0;
    panel.headsetStatus = async (connection: string) => { readsWithoutQuest++; return { ...await gated(connection), runtime: { installed: false, termsUrl: 'https://developer.oculus.com/licenses/oculussdk/' } }; };
    for (let i = 0; i < 160 && readsWithoutQuest < 2; i++) await sleep(50);
    assert.ok(readsWithoutQuest >= 2, 'the page read the status again with the runtime in it');
    await sleep(100);
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-runtime], [data-headset-runtime-offer]')`), false, 'no Runtime badge or Install offer without a Quest');
    panel.headsetStatus = gated;

    const trigger = `document.querySelector('#act-wifi').closest('.dropdown').querySelector('.dropdown-btn')`;
    const label = `${trigger}.querySelector('.ds-option-label').textContent.trim()`;
    const appearance = `(() => { const s = getComputedStyle(${trigger}); return [s.backgroundColor, s.color, s.borderColor, s.width]; })()`;
    const geometry = `(() => { const pill = ${trigger}, dev = document.querySelector('#act-dev').closest('label'), edge = el => el.getBoundingClientRect();
      const tokens = el => { const s = getComputedStyle(el); return [s.borderRadius, s.fontSize, s.fontWeight, edge(el).height]; };
      return { sameSizeAndType: JSON.stringify(tokens(pill)) === JSON.stringify(tokens(dev)), sameLine: Math.abs(edge(pill).top - edge(dev).top) < 1,
        chipGap: edge(dev).left - edge(pill).right, endsAtRowEnd: Math.abs(edge(dev).right - edge(pill.closest('.settings-toolbar')).right) < 1,
        chevron: getComputedStyle(pill, '::after').borderRightWidth !== '0px' }; })()`;
    assert.deepEqual(await evaluate(geometry), { sameSizeAndType: true, sameLine: true, chipGap: 6, endsAtRowEnd: true, chevron: true });
    assert.deepEqual(await evaluate(`[${label}, ${trigger}.getAttribute('aria-haspopup'), ${trigger}.getAttribute('aria-label'),
      ${trigger}.parentElement.getAttribute('data-ds-tooltip-title')]`), ['Cable', 'listbox', 'Quest connection: Cable', 'How to reach the Quest']);
    const cableAppearance = await evaluate(appearance) as string[];
    await evaluate(`document.querySelector('#act-dev').checked = true`);
    assert.deepEqual(cableAppearance.slice(0, 3), await evaluate(`(() => { const s = getComputedStyle(document.querySelector('#act-dev').closest('label')); return [s.backgroundColor, s.color, s.borderColor]; })()`), 'Cable matches the checked Dev server pill');
    assert.equal(await evaluate(`getComputedStyle(${trigger}, '::after').borderRightColor`), cableAppearance[1], 'Chevron uses the same accent as the label');
    const options = `[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e => [e.textContent.trim(), e.getAttribute('aria-selected')])`;
    await evaluate(`${trigger}.click()`);
    assert.deepEqual(await evaluate(options), [['Cable', 'true'], ['WiFi', 'false']]);
    await evaluate(`document.querySelector('.dropdown-list [role="option"]:last-child').click()`);
    try {
      assert.equal(await refreshing(), cableAppearance[3], 'the busy dropdown keeps its width');
      await motion('reduce');
      assert.equal(await evaluate(`getComputedStyle(${connection}.querySelector('.dropdown-btn'), '::before').animationName`), 'none', 'reduced motion stills the spinner');
      await motion('no-preference');
    } finally { wifi.resolve(); }
    await until(`${STATUS}?.hint === 'Plug in the Quest with a USB cable once to turn on ADB over Wi-Fi'`, 'the status answers for Wi-Fi');
    assert.deepEqual(await evaluate(`[${label}, localStorage.getItem('xrb.headset.connection'), ${STATUS}.text]`), ['WiFi', 'wifi', 'Disconnected']);
    await evaluate(`${trigger}.blur()`);
    await until(`JSON.stringify(${appearance}) === ${JSON.stringify(JSON.stringify(cableAppearance))}`, 'WiFi and Cable are equally accented at rest');

    // It uses the shared Select keyboard navigation and returns focus to the unchanged trigger.
    const press = async (key: string) => {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    };
    await evaluate(`${trigger}.focus()`);
    await press('ArrowDown');
    assert.deepEqual(await evaluate(options), [['Cable', 'false'], ['WiFi', 'true']]);
    await press('Home');
    await press('Enter');
    await until(`${STATUS}?.hint === 'Refresh USB connection'`, 'the status answers for the cable again');
    assert.deepEqual(await evaluate(`[${label}, localStorage.getItem('xrb.headset.connection'), document.activeElement === ${trigger}]`), ['Cable', 'cable', true]);

    // The Quest is plugged in: the badge turns green and names it on hover.
    adb.quest.cable = '2G0YC1ZF8K03EY';
    await until(`${STATUS}?.text === 'Connected'`, 'the status sees the Quest');
    assert.deepEqual(await evaluate(STATUS), { text: 'Connected', tone: 'ok', hint: 'Meta Quest 3' });
    assert.equal(await evaluate(badgeGap), 16);
    await send('Emulation.setDeviceMetricsOverride', { width: 500, height: 860, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth === 500`);
    // The full page has a minimum width; also constrain the card to exercise the row's wrap below that limit.
    await evaluate(`document.querySelector('.project-hero').style.maxWidth = '240px'`);
    const narrow = await evaluate(`(() => { const line = document.querySelector('.platform-line'), badge = line.querySelector('[data-headset-status]').getBoundingClientRect();
      const buttons = line.querySelector('.platform-options').getBoundingClientRect();
      return { wrap: badge.top >= buttons.bottom, inBounds: badge.right <= line.getBoundingClientRect().right,
        line: line.getBoundingClientRect().width, buttons: buttons.width, badge: badge.width }; })()`) as { wrap:boolean; inBounds:boolean; line:number; buttons:number; badge:number };
    assert.ok(narrow.wrap && narrow.inBounds, `the badge wraps inside the platform row: ${JSON.stringify(narrow)}`);

    await evaluate(`document.querySelector('.project-hero').style.maxWidth = '184px'`);
    assert.deepEqual(await evaluate(`(() => {
      const cable = ${trigger}.getBoundingClientRect(), dev = document.querySelector('#act-dev').closest('label').getBoundingClientRect();
      const end = document.querySelector('.settings-toolbar').getBoundingClientRect().right;
      return [dev.top - cable.bottom, end - cable.right, end - dev.right];
    })()`), [6, 0, 0], 'the pills wrap as whole controls at the same gap and keep their right edge');

    const received: unknown[] = [];
    const termsUrl = 'https://developer.oculus.com/licenses/oculussdk/';
    let installed = false, foreign = false, outdated = false;
    const retryRefresh = Promise.withResolvers<void>();
    panel.headsetStatus = async (connection: string) => {
      if (received.length === 1) await retryRefresh.promise;
      return { ...await readStatus(connection), runtime: { installed, termsUrl, ...(foreign ? { reason: FOREIGN_RUNTIME } : {}), ...(outdated ? { outdated: true } : {}) } };
    };
    panel.headsetRuntimeSetup = async (connection: string, acceptTerms: boolean) => {
      received.push({ connection, acceptTerms });
      if (received.length === 1) return { id: 501, instance: 'new-panel-install', kind: 'headset-runtime', title: 'Install XR Build Dev', state: 'failed', error: 'The Quest disconnected.', lines: ['[Quest] The Quest disconnected.'] };
      // Still running when answered; the test then clears it from the page and the panel, as Jobs > Clear finished does after a failure.
      if (received.length === 2) return { id: 503, instance: 'new-panel-cleared', kind: 'headset-runtime', title: 'Install XR Build Dev', state: 'running' };
      installed = true;
      return { id: 502, instance: 'new-panel-retry', kind: 'headset-runtime', title: 'Install XR Build Dev', state: 'done' };
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    await evaluate(`document.querySelector('.project-hero').style.maxWidth = ''`);
    await until(`!!document.querySelector('[data-headset-runtime-offer]')`, 'optional runtime row becomes available');
    assert.equal(await evaluate(`document.querySelector('[data-headset-runtime-offer]').textContent`), "Optional: install the development runtime to skip pressing Enter.Install");
    const runtimeLayout = `(() => {
      const line = document.querySelector('.platform-line'), status = line.querySelector('[data-headset-status]').getBoundingClientRect();
      const runtime = line.querySelector('[data-headset-runtime]').getBoundingClientRect();
      return { sameLine: status.top === runtime.top, inside: runtime.right <= line.getBoundingClientRect().right,
        handsGap: runtime.left - status.right === parseFloat(getComputedStyle(line).getPropertyValue('--ds-space-6')) };
    })()`;
    const grouped = { sameLine: true, inside: true, handsGap: true };
    assert.equal(await evaluate(`document.querySelector('[data-headset-runtime]').classList.contains('neutral')`), true);
    assert.equal(await evaluate(badgeGap), 16);
    assert.deepEqual(await evaluate(runtimeLayout), grouped);
    await evaluate(`document.querySelector('.project-hero').style.maxWidth = '240px'`);
    assert.deepEqual(await evaluate(runtimeLayout), grouped, 'both badges wrap together inside the narrow card');
    await evaluate(`document.querySelector('.project-hero').style.maxWidth = ''`);
    assert.equal(await evaluate(`document.querySelectorAll('[data-headset-problem]').length`), 0);
    const save = async (name: string) => {
      if (!process.env.XRB_HEADSET_PROOF) return;
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(process.env.XRB_HEADSET_PROOF, `142-${name}.png`), Buffer.from(image.data, 'base64'));
    };
    await save('runtime-offer');
    await evaluate(`(async () => {
      const url = performance.getEntriesByType('resource').find(entry => entry.name.endsWith('/features/apps/core.js')).name;
      const { state } = await import(url);
      state.jobs.set(501, { id: 501, instance: 'old-panel-rebuild', kind: 'host-rebuild', title: 'Rebuild', state: 'done', lines: ['This is an unrelated Rebuild log'] });
    })()`);
    await evaluate(`document.querySelector('[data-headset-runtime-install]').click()`);
    await until(`document.querySelector('#ask').open`);
    assert.equal(await evaluate(`document.querySelector('#ask-ok').textContent`), 'Install');
    assert.deepEqual(await evaluate(`[document.querySelector('#ask-link').textContent, document.querySelector('#ask-link').href]`), ['Meta SDK License Agreement', termsUrl]);
    assert.deepEqual(received, []);
    await evaluate(`document.querySelector('#ask-ok').click()`);
    const retry = `document.querySelector('#job-progress-retry')`;
    try {
      await until(`document.querySelector('#job-progress').open && document.querySelector('#job-progress-title').textContent === 'Runtime install failed'`);
      assert.equal(await evaluate(`document.querySelector('#job-progress-output').textContent`), '[Quest] The Quest disconnected.');
      assert.deepEqual(await evaluate(`[${retry}.hidden, ${retry}.disabled]`), [false, true], 'Retry is visible but cannot act before cable status refreshes');
      await save('runtime-failure');
    } finally { retryRefresh.resolve(); }
    await until(`!${retry}.disabled`, 'Retry is enabled after the cable refresh');
    await evaluate(`${retry}.click()`);
    await until(`document.querySelector('#ask').open`);
    await evaluate(`document.querySelector('#ask-ok').click()`);
    await until(`document.querySelector('[data-headset-runtime-install]').getAttribute('aria-busy') === 'true'`, 'the retry is installing');
    await evaluate(`(async () => {
      const url = performance.getEntriesByType('resource').find(entry => entry.name.endsWith('/features/apps/core.js')).name;
      const { state } = await import(url);
      while (!state.jobs.has(503)) await new Promise(resolve => setTimeout(resolve, 10));
      document.xrbStatusBar?.syncBlocked();
    })()`);
    await until(`[...document.querySelectorAll('body *')].some(el => !el.closest('dialog') && el.children.length === 0 && el.textContent.trim() === 'Installing')`, 'the status bar reads Installing while the runtime installs');
    await save('runtime-installing');
    // The job vanishes from the page before the page saw it end, and the panel no longer has it.
    await evaluate(`(async () => {
      const url = performance.getEntriesByType('resource').find(entry => entry.name.endsWith('/features/apps/core.js')).name;
      const { state } = await import(url);
      // The panel's answer reaches the page after the button turns busy; clear the job only once the page holds it.
      while (!state.jobs.has(503)) await new Promise(resolve => setTimeout(resolve, 10));
      state.jobs.delete(503);
      document.xrbStatusBar?.syncBlocked();
    })()`);
    await until(`!document.querySelector('[data-headset-runtime-install]').disabled && !document.querySelector('[data-headset-runtime-install]').hasAttribute('aria-busy')`, 'Install is usable again after its job was cleared');
    await evaluate(`document.querySelector('[data-headset-runtime-install]').click()`);
    await until(`document.querySelector('#ask').open`);
    await evaluate(`document.querySelector('#ask-ok').click()`);
    await until(`document.querySelector('[data-headset-runtime]').classList.contains('ok') && !document.querySelector('[data-headset-runtime-offer]')`, 'installed tag is green and the offer disappears');
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-runtime-installed], [data-headset-runtime-install]')`), false, 'a current copy shows no runtime row');
    assert.deepEqual(received, Array(3).fill({ connection: 'cable', acceptTerms: true }));
    assert.equal(await evaluate(badgeGap), 16);
    assert.deepEqual(await evaluate(runtimeLayout), grouped);
    await save('runtime-installed');

    // Installed here: Remove replaces Install, and after Remove the page offers Install again.
    const removed: string[] = [];
    panel.headsetRuntimeRemove = async (connection: string) => { removed.push(connection); installed = false; outdated = false; return { removed: true }; };
    outdated = true;
    await until(`!!document.querySelector('[data-headset-runtime-remove]')`, 'an outdated copy offers Remove');
    await save('runtime-outdated');
    assert.equal(await evaluate(`document.querySelector('[data-headset-runtime-installed]').textContent`), 'An older XR Build Dev is installed on this Quest.Remove');
    await evaluate(`document.querySelector('[data-headset-runtime-remove]').click()`);
    await until(`document.querySelector('#ask').open`);
    assert.equal(await evaluate(`document.querySelector('#ask-ok').textContent`), 'Remove');
    await evaluate(`document.querySelector('#ask-ok').click()`);
    await until(`!!document.querySelector('[data-headset-runtime-offer]')`, 'the Install offer returns after Remove');
    assert.deepEqual(removed, ['cable']);

    // Signed by another PC: the message says why, Remove replaces the disabled Install, and no Install is offered.
    foreign = true;
    await until(`!!document.querySelector('[data-headset-runtime-installed]')`, 'the other PC copy is named');
    assert.equal(await evaluate(`document.querySelector('[data-headset-runtime-installed]').textContent`), `XR Build Dev from another PC is installed on this Quest.Remove`);
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-runtime-install], [data-headset-runtime-offer]')`), false);
    await save('runtime-foreign');
  });
});

test('Headset Run shows confirmed sleep without turning off Play (Asleep badge)', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30_000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel;
  panel.packagers = { found: [{ dir: f.core, packager: packager('headset', 'Headset', true) as any, run: HEADSET_DECLARATION }], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await runSettingsClient(f.server.url).platform('launcher', 'headset');

  const adb = new StandInAdb();
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } });
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('body[data-panel-loaded] [data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    const expect = async (text: string, tone: string, runs: boolean) => {
      const button = `document.querySelector('#run-dock button')`;
      for (let i = 0; i < 160; i++) {
        if (await evaluate(`${STATUS}?.text === ${JSON.stringify(text)} && ${button}?.disabled === ${!runs}`)) {
          assert.equal((await evaluate(STATUS)).tone, tone);
          return;
        }
        await sleep(50);
      }
      assert.fail(`Expected ${text} and Play ${runs ? 'enabled' : 'disabled'}, saw ${JSON.stringify(await evaluate(STATUS))}`);
    };
    const save = async (name: string) => {
      const root = process.env.XRB_PROOF_DIR;
      if (!root) return;
      await mkdir(root, { recursive: true });
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(root, `headset-cable-${name}.png`), Buffer.from(image.data, 'base64'));
    };
    await expect('Connected', 'ok', true);
    await save('connected');
    adb.power = 'asleep';
    await expect('Asleep', 'busy', true);
    await save('asleep');
    adb.power = 'unreadable';
    await expect('Connected', 'ok', true);
    adb.quest.cable = null;
    await expect('Disconnected', 'neutral', false);
    await save('disconnected');
    assert.ok(!adb.calls.some(call => call.includes('broadcast')), 'polling never wakes the headset');
  });
});

// A Quest this PC reached over Wi-Fi before, now asleep or briefly off the network: Play waits for it, so Run stays on
// while the badge reads Disconnected, and with no Quest to install on the page offers no runtime.
test('Headset Run keeps Play on for a remembered Wi-Fi Quest that is not answering', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const headset = { ...packager('headset', 'Headset', true), developmentRuntime: { termsUrl: 'https://developer.oculus.com/licenses/oculussdk/', identity: async () => null } };
  panel.packagers = { found: [{ dir: f.core, packager: headset as any, run: HEADSET_DECLARATION }], problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await runSettingsClient(f.server.url).platform('launcher', 'headset');
  const adb = new StandInAdb(), wifiAddress = { value: '192.168.1.42:5555' as string | null };
  Object.assign(adb.quest, { cable: null, listening: true });
  adb.wifiUnreachable = true;
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, hold: adb.hold, settleMs: 0, wifi: { read: async () => wifiAddress.value, write: async address => { wifiAddress.value = address; } } });

  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 240; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${JSON.stringify(await evaluate(STATUS))}`); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('body[data-panel-loaded] [data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`document.querySelector('.platform-options [data-choice="webxr:headset"]')?.getAttribute('aria-pressed') === 'true'`, 'Run is on Headset');
    await until(`${STATUS}?.text === 'Disconnected'`, 'the cable status is read');
    await evaluate(`document.querySelector('#act-wifi').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    await evaluate(`document.querySelector('.dropdown-list [role="option"]:last-child').click()`);
    await until(`localStorage.getItem('xrb.headset.connection') === 'wifi' && ${STATUS}?.text === 'Disconnected' && /same network/.test(${STATUS}.hint)`, 'the Wi-Fi status is read');
    // Point at the badge so the picture shows what it says.
    const badge = await evaluate(`(() => { const r = document.querySelector('[data-headset-status]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...badge });
    await until(`[...document.querySelectorAll('.ds-tooltip')].some(tip => tip.checkVisibility() && /same network/.test(tip.textContent))`, 'the badge explains itself on hover');
    const proof = process.env.XRB_PROOF_DIR ?? process.env.XRB_HEADSET_PROOF;
    if (proof) {
      await mkdir(proof, { recursive: true });
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(proof, 'headset-wifi-waiting.png'), Buffer.from(image.data, 'base64'));
    }

    assert.deepEqual(await evaluate(STATUS), { text: 'Disconnected', tone: 'neutral', hint: HEADSET_WIFI_WAITING });
    assert.deepEqual(await evaluate(`[document.querySelector('#run-dock button').disabled, document.querySelector('#run-dock button').title]`), [false, ''], 'Play is on');
    assert.equal(await evaluate(`!!document.querySelector('[data-headset-runtime], [data-headset-runtime-offer], [data-headset-problem]')`), false, 'no Runtime badge, Install offer or problem');
    const device = (await f.request('GET', '/api/headset/device?connection=wifi')).json;
    assert.deepEqual(device, { tools: true, quest: null, reason: HEADSET_WIFI_WAITING, problem: false, waiting: true }, 'the panel reports no runtime without a Quest');
  });
});
