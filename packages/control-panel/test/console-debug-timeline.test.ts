import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';

// XR2-211 removes the drawer controls, not capture state or download (covered by hand-timeline.test.ts).
test('Debug has no Hand timeline before or during a capture', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'console-debug-timeline' });
  const app = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());

  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${panel.url}?project=sample`, `!!document.xrbConsole && !!document.querySelector('.proj.selected[data-id="sample"]')`);
    await evaluate(`(async () => { document.querySelector('[data-console-item="debug"]').click(); await document.xrbConsole.debug.load(); })()`);
    const drawer = () => evaluate(`(() => {
      const panel = document.querySelector('#activity-debug');
      return { shown: !panel.hidden && document.xrbConsole.open && document.xrbConsole.tab === 'debug',
        timeline: !!panel.querySelector('[aria-label="Hand timeline"]') || /Hand timeline|Download timeline/i.test(panel.innerText) };
    })()`);
    assert.deepEqual(await drawer(), { shown: true, timeline: false }, 'opening Debug does not offer a capture');

    const project = await (await fetch(`${panel.url}/api/projects/sample`)).json();
    const capture = panel.panel.runner.handTimelines.start(project.id);
    const { state } = await (await fetch(`${panel.url}/api/run`)).json();
    assert.deepEqual(state.handTimeline, { id: capture, projectId: project.id, phase: 'capturing' });
    await evaluate('document.xrbConsole.refreshData()');
    assert.deepEqual(await drawer(), { shown: true, timeline: false }, 'a capture does not add a section to Debug');
  });
});
