import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Requested: the selected-tab underline is equally thick on every tab bar. At a 187.5% display scale (Windows 150%
// with 125% browser zoom) the Runtime tabs drew it one device row thick and Active / Run two, because a 1px fill
// lands on one or two device rows depending on each bar's sub-pixel position. A thickness of whole device pixels
// draws the same rows wherever the bar lands: two here, like Active and Run.
test('every panel tab bar draws its selected-tab underline two device pixels thick at a 187.5% display scale', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 0, mobile: false });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    assert.equal(await evaluate('devicePixelRatio'), 1.875);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    // Runtime and App folded to their tab rows, as in the reported view.
    const bars = ['nav-tabs', 'project-workflow-tabs', 'settings-section-tabs', 'app-section-tabs'];
    const shown = `${JSON.stringify(bars)}.every(name => document.querySelector('.' + name + ' > .xrb-tab-indicator:not([hidden])')?.getBoundingClientRect().width > 0)`;
    for (let i = 0; i < 100 && !await evaluate(shown); i++) {
      await evaluate(`for (const card of document.querySelectorAll('.component-settings-card, .app-settings-card')) if (!card.hasAttribute('data-collapsed')) card.querySelector('[data-collapse]')?.click()`);
      await sleep(50);
    }
    const thickness = await evaluate(`${JSON.stringify(bars)}.map(name => { const rows = document.querySelector('.' + name + ' > .xrb-tab-indicator').getBoundingClientRect().height * devicePixelRatio;
      return { bar: name, rows: Math.round(rows), wholeRows: Math.abs(rows - Math.round(rows)) < 0.05 }; })`);
    assert.deepEqual(thickness, bars.map(bar => ({ bar, rows: 2, wholeRows: true })));
  }, { deviceScaleFactor: 1.875 });
});
