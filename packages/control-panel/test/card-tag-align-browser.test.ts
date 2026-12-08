import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Every tag an app card can show (publishing, queued, published, archived, error…) sits optically level with the app's
// name: the x-height centres of the tag's text and the name meet, measured at 125% as the person uses the panel.
test('app card tags are optically level with the app name at 125%', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await sleep(500);
    const variants = [['published', 'neutral', 'publishing'], ['published', 'neutral', 'activating'], ['published', 'neutral', 'queued'], ['published', 'ok', 'published'], ['published', 'busy', 'published'], ['pill', 'busy', 'archived'], ['pill', 'err', 'error']];
    for (const [slot, tone, text] of variants) {
      const offset = await evaluate(`(() => {
        const card = document.querySelector('[data-id="launcher"]'); card.querySelector('.meta')?.remove(); card.querySelectorAll('.published, .pill').forEach(e => e.remove());
        const holder = document.createElement('div'); holder.className = '${slot}'; holder.innerHTML = '<span class="state ${tone}">${text}</span>'; card.append(holder);
        const centre = (el) => { const cs = getComputedStyle(el), mark = document.createElement('span'); mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
          el.append(mark); const baseline = mark.getBoundingClientRect().bottom; mark.remove();
          const g = document.createElement('canvas').getContext('2d'); g.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          return baseline - g.measureText('x').actualBoundingBoxAscent / 2; };
        return centre(holder.querySelector('.state')) - centre(card.querySelector('.name'));
      })()`) as number;
      assert.ok(Math.abs(offset) <= 0.5, `${text} sits ${offset.toFixed(2)}px off the name's centre`);
    }
  });
});
