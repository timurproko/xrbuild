import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Asked for: "when some app is running and i select another one the top controlls need to show state for runnign app so i
// can stop it any time even other app selected". While one app runs, the Apps header's Stop, Pause, capture and status are
// that app's whichever app or tab is selected, and the selected app's own Start blocker counts only once nothing runs.
test('while an app runs, the Apps header stays its own with another app selected, and its Stop stops it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'run-dock-running-app' });
  for (const manifest of [{ name: 'Runner', kind: 'app', entry: 'dist' }, { name: 'Blocked', kind: 'app', entry: 'dist', display: 'missing-display' }]) {
    const project = path.join(workspace, 'projects/unsorted', manifest.name.toLowerCase());
    await fs.mkdir(path.join(project, 'dist'), { recursive: true });
    await fs.writeFile(path.join(project, 'dist/index.html'), `<title>${manifest.name}</title>`);
    await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify(manifest));
  }
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  const panel = server.panel as any, runner = panel.runner;
  panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  // Inert run states, not a native app: the header shows what the runner publishes, and Stop ends the run as a runner does.
  const stopped: string[] = [];
  runner.stop = async () => { stopped.push(runner.state().projectId); runner.set({ phase: 'idle' }); };
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (js: string, message = js) => { for (let i = 0; i < 200; i++) { if (await evaluate(js)) return; await sleep(40); } assert.fail(`${message}\n${JSON.stringify(await evaluate(HEADER))}`); };
    const row = (name: string) => `[...document.querySelectorAll('#projects .proj')].find(b => b.textContent.trim().startsWith(${JSON.stringify(name)}))`;
    const HEADER = `(() => {
      const host = document.querySelector('#run-dock [data-panel-run-control]'), run = host?.querySelector('.ds-run-button:not([data-run-pause])');
      const pause = host?.querySelector('[data-run-pause]'), status = host?.querySelector('#run-state');
      return { run: run && [run.getAttribute('aria-label'), run.disabled, run.dataset.tooltip], pause: pause && [pause.disabled, pause.dataset.tooltip],
        status: status && [status.textContent, status.dataset.tooltip ?? null], camera: !!host?.querySelector('.shot-camera'), target: host?.xrbRunTarget?.id ?? null };
    })()`;
    const header = () => evaluate(HEADER) as Promise<{ run: [string, boolean, string]; pause: [boolean, string]; status: [string, string | null]; camera: boolean; target: string | null }>;
    await navigate(server.url, `!!${row('Blocked')} && !!${row('Runner')}`);
    const runnerId = await evaluate(`${row('Runner')}.dataset.id`) as string;
    await evaluate(`${row('Blocked')}.click()`);
    const reason = 'missing-display (not available): choose another one in Runtime > General to run';
    await until(`(${HEADER}).run?.[2] === ${JSON.stringify(reason)}`, 'with nothing running, the selected app\'s blocker disables its Start');

    // Runner launches while Blocked is selected: its Stop waits until it runs, and the header already reads its launch.
    const startedMs = Date.now(), target = JSON.stringify([runnerId, startedMs]);
    runner.set({ projectId: runnerId, projectName: 'Runner', platform: 'browser', mode: 'built', phase: 'starting', startedMs, channelUrl: null });
    await until(`(${HEADER}).status?.[0] === 'Launching'`);
    assert.deepEqual((await header()).run, ['Stop', true, 'Stop Runner'], 'Stop is Runner\'s and waits while it launches');

    runner.set({ phase: 'running', channelUrl: 'ws://127.0.0.1:9/channel' });
    await until(`(${HEADER}).run?.[1] === false`);
    const live = { run: ['Stop', false, 'Stop Runner'], pause: [false, 'Pause'], status: ['Running', 'Running · Runner'], camera: true, target };
    assert.deepEqual(await header(), live, 'with Blocked selected, Stop, Pause, capture and status are Runner\'s; Blocked\'s reason does not disable Stop');
    assert.equal(await evaluate(`!!${row('Runner')}.querySelector('.run-dot') && !${row('Blocked')}.querySelector('.run-dot')`), true, 'the list dot stays on Runner');
    // Publish is offered only to a published app; Run ('display') comes last so Stop is pressed from Run.
    const surfaces = await evaluate(`[...document.querySelectorAll('[data-surface]')].map(tab => tab.dataset.surface).filter(s => s !== 'display')`) as string[];
    assert.ok(surfaces.includes('build'), `Build is offered: ${surfaces}`);
    for (const surface of [...surfaces, 'display']) {
      await evaluate(`document.querySelector('[data-surface=${surface}]').click()`);
      await sleep(100);
      assert.deepEqual(await header(), live, `on ${surface} the header still belongs to Runner`);
    }

    await evaluate(`document.querySelector('#run-dock .ds-run-button:not([data-run-pause])').click()`);
    await until(`(${HEADER}).run?.[2] === ${JSON.stringify(reason)}`, 'once Runner stops, the header is Blocked\'s again');
    assert.deepEqual(stopped, [runnerId], 'Stop stopped Runner, with Blocked still selected');
    assert.deepEqual((await header()).run, ['Start', true, reason]);
    assert.equal(await evaluate(`document.querySelector('#projects .proj.selected')?.dataset.id`), await evaluate(`${row('Blocked')}.dataset.id`), 'the selection stays on Blocked');
  });
});
