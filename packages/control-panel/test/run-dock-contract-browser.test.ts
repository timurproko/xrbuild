import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('selected app header retains the run, pause and status DOM mounts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(fixture.server.url, `!!document.querySelector('#run-dock [data-panel-run-control] #run-state') && !document.querySelector('#run-dock').hidden`);
    assert.deepEqual(await evaluate(`(() => {
      const dock = document.querySelector('#run-dock');
      const control = dock.querySelector('[data-panel-run-control]');
      const run = control.querySelector('.xrb-run-button:not([data-run-pause])');
      const pause = control.querySelector('[data-run-pause]');
      const status = control.querySelector('#run-state');
      return [control.classList.contains('run-project'), control.classList.contains('xrb-run-control'),
        run.tagName, run.type, run.getAttribute('aria-label'), pause.tagName, pause.type,
        pause.classList.contains('xrb-run-button'), pause.classList.contains('xrb-run-pause'),
        pause.getAttribute('aria-label'), pause.disabled, status.tagName,
        status.classList.contains('xrb-run-status'), status.getAttribute('role'), status.textContent];
    })()`), [true, true, 'BUTTON', 'button', 'Start', 'BUTTON', 'button', true, true, 'Pause', true, 'SPAN', true, 'status', 'Ready']);
  });
});
