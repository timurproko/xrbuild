import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('publisher dropdown aligns marked and unmarked destinations and retains their status', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${fixture.server.url}gallery/fixtures/workflow-card.html?state=publish-marks`, `document.documentElement.dataset.fixtureReady === 'true'`);
    const options = await evaluate(`(() => {
      const tokenColor = token => { const probe = document.createElement('span'); probe.style.color = 'var(' + token + ')'; document.body.append(probe); const result = getComputedStyle(probe).color; probe.remove(); return result; };
      return [...document.querySelectorAll('[role="option"]')].map(option => {
        const dot = option.querySelector('.xrb-status-dot'), label = option.querySelector('.xrb-option-label'), style = getComputedStyle(dot);
        return { label: label.textContent, left: label.getBoundingClientRect().left, inset: label.getBoundingClientRect().left - option.getBoundingClientRect().left, hidden: dot.getAttribute('aria-hidden'),
          placeholder: dot.classList.contains('placeholder'), background: style.backgroundColor, shadow: style.boxShadow,
          expectedOk: tokenColor('--ok'), expectedWarn: tokenColor('--warn') };
      });
    })()`);
    assert.deepEqual(options.map((option: any) => option.label), ['127.0.0.1', 'xrbuild.dev', 'Azure (not configured)']);
    assert.ok(options.every((option: any) => Math.abs(option.left - options[0].left) < 1), 'all labels share the reserved dot column');
    assert.ok(options.every((option: any) => option.hidden === 'true'), 'status dots are decorative');
    assert.deepEqual(options.map((option: any) => option.placeholder), [false, true, false]);
    assert.equal(options[1].background, 'rgba(0, 0, 0, 0)');
    assert.equal(options[1].shadow, 'none');
    assert.equal(options[0].background, options[0].expectedOk);
    assert.equal(options[2].background, options[2].expectedWarn);
    await evaluate(`document.querySelectorAll('[role="option"]')[0].click()`);
    assert.deepEqual(await evaluate(`(() => { const button = document.querySelector('[name="publication.publisher"]').closest('.dropdown').querySelector('.dropdown-btn'); return [button.querySelector('.xrb-option-label').textContent, button.querySelector('.xrb-status-dot').classList.contains('ok')]; })()`), ['127.0.0.1', true]);
    await navigate(`${fixture.server.url}design?page=select`, `!!document.querySelector('[name="sample-select"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`);
    await evaluate(`document.querySelector('[name="sample-select"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    const plain = await evaluate(`(() => { const option = document.querySelector('[role="option"]'); const label = option.querySelector('.xrb-option-label'); return { inset: label.getBoundingClientRect().left - option.getBoundingClientRect().left, dots: document.querySelectorAll('[role="option"] .xrb-status-dot').length }; })()`);
    assert.equal(plain.dots, 0, 'an entirely unmarked list does not reserve dots');
    assert.ok(plain.inset < options[0].inset, 'unmarked labels do not reserve the marked list’s dot column');
  });
});
