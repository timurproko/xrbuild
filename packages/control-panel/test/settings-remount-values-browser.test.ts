import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('project reload refreshes saved Run switch and Render stepper values', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  await client.choose('launcher', { general: { fullscreen: false, frameGovernor: true, frameGovernorMinFps: 30, frameGovernorTargetHz: 45, frameGovernorStepFps: 15 } });
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`${runSettingsRead('launcher')} && !!document.querySelector('#act-fullscreen') && !!document.querySelector('#settings-frameGovernorMinFps')`);
    assert.deepEqual(await evaluate(`[document.querySelector('#act-fullscreen').checked, document.querySelector('#settings-frameGovernorMinFps').value]`), [false, '30']);
    await client.choose('launcher', { general: { fullscreen: true, frameGovernor: true, frameGovernorMinFps: 45, frameGovernorTargetHz: 45, frameGovernorStepFps: 15 } });
    f.server.hub.send('project', {});
    await until(`document.querySelector('#act-fullscreen').checked`);
    await until(`document.querySelector('#settings-frameGovernorMinFps').value==='45'`);
    assert.deepEqual(await evaluate(`[document.querySelector('#act-fullscreen').checked, document.querySelector('#settings-frameGovernorMinFps').value]`), [true, '45']);
  });
});
