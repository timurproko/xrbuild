import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Every tag an app card can show (Live, Publishing, Queued, Archived, Error…) is the shared status chip as is, like the
// Run tab's summary chips (same size, weight and capital first letter), and its box is centred in the card, in the normal,
// hovered and selected states, measured at 125% as the person uses the panel.
test('app card tags are the shared chips, centred in the card in every state at 125%', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
    await sleep(500);
    // A summary chip as the Run tab draws it, for the reference style.
    const chip = await evaluate(`(() => { const c = document.createElement('span'); c.className = 'state neutral'; c.textContent = 'Ready';
      document.body.append(c); const cs = getComputedStyle(c), r = [cs.fontSize, cs.fontWeight, cs.textTransform, cs.paddingTop, cs.paddingLeft]; c.remove(); return r; })()`) as string[];
    const variants = [['published', 'neutral', 'Publishing'], ['published', 'neutral', 'Activating'], ['published', 'neutral', 'Queued'], ['published', 'ok', 'Live'], ['published', 'busy', 'Live'], ['pill', 'busy', 'Archived'], ['pill', 'err', 'Error']];
    for (const cardState of ['normal', 'hover', 'selected']) {
      for (const [slot, tone, text] of variants) {
        const r = await evaluate(`(() => {
          const card = document.querySelector('[data-id="launcher"]'); card.querySelector('.meta')?.remove(); card.querySelectorAll('.published, .pill').forEach(e => e.remove());
          card.classList.toggle('selected', ${JSON.stringify(cardState)} === 'selected');
          if (${JSON.stringify(cardState)} === 'hover') card.style.borderColor = 'var(--field-hover-line)'; else card.style.borderColor = '';
          const holder = document.createElement('div'); holder.className = '${slot}'; holder.innerHTML = '<span class="state ${tone}">${text}</span>'; card.append(holder);
          const tag = holder.querySelector('.state'), box = tag.getBoundingClientRect(), outer = card.getBoundingClientRect(), cs = getComputedStyle(tag);
          const centre = outer.top + card.clientTop + card.clientHeight / 2;
          return { offset: box.top + box.height / 2 - centre, style: [cs.fontSize, cs.fontWeight, cs.textTransform, cs.paddingTop, cs.paddingLeft], translate: getComputedStyle(holder).translate };
        })()`) as { offset: number; style: string[]; translate: string };
        assert.ok(Math.abs(r.offset) <= 0.5, `${text} (${cardState}) is ${r.offset.toFixed(2)}px off the card's centre`);
        assert.deepEqual(r.style, chip, `${text} (${cardState}) has the summary chips' size, weight and padding`);
        assert.equal(r.translate, 'none', `${text} (${cardState}) is not nudged`);
      }
    }
    // The real hover, as the pointer gives it: still centred.
    await evaluate(`(() => { const card = document.querySelector('[data-id="launcher"]'); card.classList.remove('selected'); card.style.borderColor = ''; })()`);
    const rect = await evaluate(`(() => { const r = document.querySelector('[data-id="launcher"]').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
    await sleep(200);
    const hovered = await evaluate(`(() => { const card = document.querySelector('[data-id="launcher"]'), tag = card.querySelector('.state'), box = tag.getBoundingClientRect(), outer = card.getBoundingClientRect();
      return { hover: card.matches(':hover'), offset: box.top + box.height / 2 - (outer.top + card.clientTop + card.clientHeight / 2) }; })()`) as { hover: boolean; offset: number };
    assert.equal(hovered.hover, true, 'the card is hovered');
    assert.ok(Math.abs(hovered.offset) <= 0.5, `hovered, the tag is ${hovered.offset.toFixed(2)}px off the card's centre`);
  });
});
