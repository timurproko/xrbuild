import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { RequiredItem } from '../ui/shared/models/required-items.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const SUBTABS = `[...document.querySelectorAll('[role="tab"][id^="app-subtab-"]')].map(tab => [tab.textContent, tab.dataset.dot ?? null])`;
const SECTION_DOTS = `[...document.querySelectorAll('.app-settings-card [role="tab"][data-dot]:not([id^="app-subtab-"])')].map(tab => tab.textContent)`;
const PLAY = `document.querySelector('#run-dock button:not([data-run-pause])')`;

test('a made-up library\'s required item holds Play, dots only its small tab and section, and a refused run opens that tab without an error', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // A scanner library that needs its calibration, shown in its Setup small tab; nothing in the panel knows it.
  const scanner = {
    label: 'Scanner',
    parameters: {
      generalTab: { type: 'heading', label: 'General', subtab: true },
      beep: { type: 'toggle', label: 'Beep', default: 'on' },
      setupTab: { type: 'heading', label: 'Setup', subtab: true },
    },
    required: [{ id: 'calibration', label: 'Calibration', subtab: 'setupTab' }],
  };
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'], componentLibraries: { 'bundled:scanner': { props: {} } } }, libraries: { scanner } });
  let state: RequiredItem['state'] = 'needed';
  f.server.panel.requiredItemChecks.set('calibration', async () => ({ state }));
  if (process.env.XRB_PROOF_DIR) await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1000, deviceScaleFactor: 1, mobile: false });
    const capture = async (name: string) => {
      if (!process.env.XRB_PROOF_DIR) return;
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, name), Buffer.from(image.data, 'base64'));
    };
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${expr}: ${JSON.stringify(await evaluate(expr))}`); };
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`!!document.querySelector('[role="tab"][id^="app-subtab-"]')`);
    };
    const tab = (name: string) => evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-${name}"]').click()`);
    const item = `document.querySelector('[data-required-item="calibration"]')`;
    await open();
    await tab('setupTab');
    await until(`${item}?.textContent === 'Calibration: not ready'`);
    await until(`JSON.stringify(${SUBTABS}) === ${JSON.stringify(JSON.stringify([['General', null], ['Setup', 'warning']]))}`);
    assert.deepEqual(await evaluate(SECTION_DOTS), ['Scanner']);
    await until(`${PLAY}?.disabled && ${PLAY}.dataset.tooltip === 'Calibration not ready: see Scanner > Setup'`);
    await capture('required-item-made-up-not-ready.png');
    // Ready: no dot, and Play is on.
    state = 'ready';
    await open();
    await until(`${item}?.textContent === 'Calibration: ready'`);
    await until(`JSON.stringify(${SUBTABS}) === ${JSON.stringify(JSON.stringify([['General', null], ['Setup', null]]))}`);
    assert.deepEqual(await evaluate(SECTION_DOTS), []);
    await until(`!${PLAY}.disabled && ${PLAY}.dataset.tooltip === 'Start'`);
    await capture('required-item-made-up-ready.png');
    // The page's answer is behind the panel's: the refused run opens the small tab and Play waits, with no error window.
    state = 'needed';
    await tab('generalTab');
    await evaluate(`${PLAY}.click()`);
    await until(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-setupTab"]').getAttribute('aria-selected') === 'true'`);
    await until(`${PLAY}.disabled && ${PLAY}.dataset.tooltip === 'Calibration not ready: see Scanner > Setup'`);
    await until(`JSON.stringify(${SUBTABS}) === ${JSON.stringify(JSON.stringify([['General', null], ['Setup', 'warning']]))}`);
    await sleep(300);
    assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false, 'no Something went wrong window');
    await capture('required-item-made-up-refused.png');
  });
});
