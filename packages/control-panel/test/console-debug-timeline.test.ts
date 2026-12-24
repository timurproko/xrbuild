import assert from 'node:assert/strict';
import test from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// XR2-211 removes the drawer controls, not capture state or download (covered by hand-timeline.test.ts).
test('Debug has no Hand timeline before or during a capture', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server, request, get } = await componentSettingsFixture(t);
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const project = await get();
  assert.equal(project.id, 'launcher');

  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', ${JSON.stringify(project.id)})` });
    await navigate(server.url, `!!document.querySelector('[data-console-item="debug"]') && !!document.querySelector('#projects .proj.selected[data-id="launcher"]')`);
    await evaluate(`(async () => { document.querySelector('[data-console-item="debug"]').click(); await document.xrbConsole.debug.load(); })()`);
    const drawer = () => evaluate(`(() => {
      const panel = document.querySelector('#activity-debug');
      return { shown: !panel.hidden && document.xrbConsole.open && document.xrbConsole.tab === 'debug',
        timeline: !!panel.querySelector('[aria-label="Hand timeline"]') || /Hand timeline|Download timeline/i.test(panel.innerText) };
    })()`);
    assert.deepEqual(await drawer(), { shown: true, timeline: false }, 'opening Debug does not offer a capture');

    const capture = server.panel.runner.handTimelines.start(project.id);
    const { status, json } = await request('GET', '/api/run');
    assert.equal(status, 200);
    assert.deepEqual(json.state.handTimeline, { id: capture, projectId: project.id, phase: 'capturing' });
    await evaluate('document.xrbConsole.refreshData()');
    assert.deepEqual(await drawer(), { shown: true, timeline: false }, 'a capture does not add a section to Debug');
  });
});
