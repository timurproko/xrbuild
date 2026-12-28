import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sleep, withBrowser } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

// The Camera Projection agreement requirement applies after startup, even before the selected app's first settings render.
test('Camera Projection agrees with both mode labels while the selected app’s Run settings load', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const { server } = await componentSettingsFixture(t, { plain: { name: 'Viewer', display: 'desktop', inputs: ['mouse', 'keyboard'] } });
  await runSettingsClient(server.url).choose('plain', { general: { perspective: false } });
  const camera = `document.querySelector('#act-flat')`;
  const viewer = `document.querySelector('nav .proj[data-id="plain"]')`;
  const mode = `[${camera}.checked, ${camera}.parentElement.querySelector('.ds-switch-side').textContent, ${camera}.getAttribute('aria-description')]`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      window.fetch = async (url, options) => {
        const response = await realFetch(url, options);
        if (url === '/api/projects/plain/portable-run' && options?.method !== 'PUT' && !window.releaseViewerRunSettings) {
          window.viewerRunSettingsStatus = response.status;
          await new Promise(resolve => { window.releaseViewerRunSettings = resolve; });
        }
        if (url === '/api/projects/plain/portable-run/platform/desktop') {
          await new Promise(resolve => { window.releaseViewerPreview = resolve; });
        }
        return response;
      };
    ` });
    const until = async (condition: string, message: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(message);
    };
    await navigate(`${server.url}?project=launcher`, `document.body?.hasAttribute('data-panel-loaded') && !!${viewer}`);
    await evaluate(`${viewer}.click()`);
    await until(`!!window.releaseViewerRunSettings && !!${camera}`, 'the General switch is shown with Viewer’s settings response held');
    assert.equal(await evaluate('window.viewerRunSettingsStatus'), 200);
    assert.deepEqual(await evaluate(`${camera}.click(); ${mode}`), [true, 'Perspective', 'Perspective'], 'an attempted loading-time click leaves the displayed mode consistent');
    assert.equal(await evaluate(`${camera}.disabled`), true, 'the switch cannot edit the still-unloaded settings');

    await until(`!!window.releaseViewerPreview`, 'the desktop preview is ready to paint');
    await evaluate('window.releaseViewerPreview()');
    await until(`${mode}[1] === 'Orthographic'`, 'the desktop preview paints the saved mode before the active read returns');
    assert.deepEqual(await evaluate(`${camera}.click(); [...${mode}, ${camera}.disabled]`), [false, 'Orthographic', 'Orthographic', true], 'a painted preview is still locked and cannot change the switch or either label');

    await evaluate('window.releaseViewerRunSettings()');
    await until(`${camera}?.disabled === false`, 'Viewer’s loaded Camera Projection is editable');
    assert.deepEqual(await evaluate(mode), [false, 'Orthographic', 'Orthographic'], 'the enabled switch shows the selected app’s saved mode');
  });
});
