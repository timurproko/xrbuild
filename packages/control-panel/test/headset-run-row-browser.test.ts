// The Headset Run row. The owner asked for the Quest's state as a grey Disconnected or green Connected label in the
// panel's own badge style, and for the connection as one checkbox named WiFi at the row's right end, in place of the
// Quest's name as plain text and a Cable / Wi-Fi switch after the Headset tab.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';
import { HeadsetLink } from '../src/headset-adb.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in this fixture'); } });

// The status after the Headset tab as the person reads it: its words, its badge tone and what pointing at it says.
const STATUS = `(() => { const badge = document.querySelector('[data-headset-status]'); return badge && {
  text: badge.textContent, tone: ['neutral', 'ok'].filter(tone => badge.classList.contains('state') && badge.classList.contains(tone)).join(),
  hint: badge.getAttribute('data-xrb-tooltip-title') }; })()`;

test('Headset Run shows a grey Disconnected or green Connected badge and a WiFi checkbox at the right end', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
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

  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    // The page reads the Quest every three seconds and the panel keeps a reading for one.
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 240; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${message}\n${JSON.stringify(await evaluate(STATUS))}`); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('body[data-panel-loaded] [data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`document.querySelector('.platform-options [data-choice="webxr:headset"]')?.getAttribute('aria-pressed') === 'true'`, 'Run is on Headset');

    await until(`${STATUS}?.hint === 'Plug in the Quest with a USB cable and turn on Developer Mode'`, 'the status names the missing Quest');
    assert.deepEqual(await evaluate(STATUS), { text: 'Disconnected', tone: 'neutral', hint: 'Plug in the Quest with a USB cable and turn on Developer Mode' });

    // One checkbox named WiFi, off for the cable, in the group that ends at the row's right edge and not after the tab.
    assert.deepEqual(await evaluate(`(() => { const wifi = document.querySelector('#act-wifi'), pill = wifi.closest('label');
      const edge = element => element.getBoundingClientRect(), group = edge(wifi.closest('.settings-tools')), row = edge(document.querySelector('.settings-toolbar'));
      return { type: wifi.type, name: pill.textContent.trim(), checked: wifi.checked, endsAtRowEnd: Math.abs(group.right - row.right) < 1,
        afterStatus: edge(pill).left > edge(document.querySelector('[data-headset-status]')).right, switches: document.querySelectorAll('.headset-connection, [data-connection]').length }; })()`),
      { type: 'checkbox', name: 'WiFi', checked: false, endsAtRowEnd: true, afterStatus: true, switches: 0 });

    // Checked means Wi-Fi: this browser keeps it, and the panel is asked for a Quest over Wi-Fi.
    await evaluate(`document.querySelector('#act-wifi').click()`);
    await until(`${STATUS}?.hint === 'Plug in the Quest with a USB cable once to turn on ADB over Wi-Fi'`, 'the status answers for Wi-Fi');
    assert.deepEqual(await evaluate(`[document.querySelector('#act-wifi').checked, localStorage.getItem('xrb.headset.connection'), ${STATUS}.text]`), [true, 'wifi', 'Disconnected']);
    await evaluate(`document.querySelector('#act-wifi').click()`);
    await until(`${STATUS}?.hint === 'Plug in the Quest with a USB cable and turn on Developer Mode'`, 'the status answers for the cable again');
    assert.deepEqual(await evaluate(`[document.querySelector('#act-wifi').checked, localStorage.getItem('xrb.headset.connection')]`), [false, 'cable']);

    // The Quest is plugged in: the badge turns green and names it on hover.
    adb.quest.cable = '2G0YC1ZF8K03EY';
    await until(`${STATUS}?.text === 'Connected'`, 'the status sees the Quest');
    assert.deepEqual(await evaluate(STATUS), { text: 'Connected', tone: 'ok', hint: 'Meta Quest 3' });
  });
});
