import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Every frame, the Apps run control's caption, the app fps meter beside it and the step the test has reached.
const SAMPLER = `window.__samples = []; window.__step = 'before'; (function tick() {
  const fps = document.querySelector('#stats-dock [data-stat="page"] b');
  window.__samples.push({ step: window.__step, status: document.querySelector('#run-state')?.textContent.trim() ?? null, fps: fps ? fps.textContent.trim() : null });
  window.__sampling = requestAnimationFrame(tick); })();`;
const transitions = (values: unknown[]) => values.filter((v, i) => i === 0 || v !== values[i - 1]);
// The native host's own status lines (native/host/tests/host_tests.cpp): no page frame yet, then the page drawing.
const NO_FRAMES = '@status {"uptimeS":3.2,"session":false,"stereo":false,"pageFps":null,"frameMs":null,"latencyMs":null,"eyeW":null,"eyeH":null,"pageAgeMs":null,"handsHz":0.0,"handState":"off","hands":0,"clients":1}';
const DRAWING = '@status {"uptimeS":3.2,"session":false,"stereo":false,"pageFps":60.0,"frameMs":16.60,"latencyMs":null,"eyeW":1920,"eyeH":1080,"pageAgeMs":120,"handsHz":0.0,"handState":"off","hands":0,"clients":1}';

// Intent: pressing Run showed Running at once although the app had not launched, then Launching, then Running again.
// The caption reads Launching from the press until the app draws (its fps meter starts), then Running, on a first Run
// and on a Run after an earlier one ended.
test('Run reads Launching from the press until the app draws, then Running, also after an earlier run', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  // A fixture core with an inert host executable: the run never needs a native build, here or in CI.
  const root = await temporaryDirectory(t, { prefix: 'run-status-order' }), repo = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(path.join(repo, 'native/host/build/Release'), { recursive: true });
  await fs.writeFile(path.join(repo, 'native/host/build/Release/app-host.exe'), 'inert host; start intercepted');
  const project = path.join(workspace, 'projects/Apps/viewer');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Viewer', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Viewer</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  const panel = server.panel as any, runner = panel.runner;
  panel.packagers = { found: [], problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.preparationNeeded = async () => false;
  panel.missingPlugins = async () => [];
  panel.nativeProviders = async () => ({ providers: [{ role: 'display', name: 'desktop', kind: 'builtin', available: true, label: 'Desktop' }], error: null, rejected: [] });
  // The native launch is the one stand-in. It sets the run state the way HostRunner.start does and waits for the test at
  // each step a real launch takes: the panel prepares before the runner starts, during which the page shows only what it
  // decided on the press, and the host process is up (phase running) before its page has drawn a frame.
  let prepared = Promise.withResolvers<void>(), hostUp = Promise.withResolvers<void>(), launched = Promise.withResolvers<void>();
  runner.start = async (req: any) => {
    await prepared.promise;
    runner.set({ platform: req.screenshotPlatform, capture: { epoch: randomUUID(), enabledKinds: [], changedAtMs: performance.now() }, projectId: req.projectId, projectName: req.projectName ?? req.projectId, mode: req.mode, flat: !!req.flat, switchable: false, switchView: false, cameraAvailable: false, cameraView: false, phase: 'starting', pid: null, startedMs: Date.now(), channelUrl: null, devUrl: null, status: null, warning: null, foreign: [] });
    launched.resolve();
    await hostUp.promise;
    runner.set({ pid: 4242, phase: 'running' });
  };
  // Stop ends the run the way the host's exit does: the run keeps the last status line it reported.
  runner.stop = async () => {
    runner.set({ phase: 'stopping' });
    runner.set({ phase: 'idle', pid: null, channelUrl: null, devUrl: null, last: { projectId: runner.state().projectId, exitCode: 0, endedMs: Date.now(), lines: [], forced: false }, warning: null, foreign: [] });
  };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // Hold the Apps page's post-Start read at its real pre-frame snapshot, without holding the live event stream.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`(() => {
      const realFetch = window.fetch.bind(window);
      window.__runRequests = 0;
      window.fetch = (input, init) => {
        const u = new URL(String(input instanceof Request ? input.url : input), location.href);
        if (u.pathname !== '/api/run' && u.pathname !== '/api/run/stop') return realFetch(input, init);
        window.__runRequests++;
        // Let the page's JSON consumers finish their microtasks before marking an answer delivered.
        const applied = () => setTimeout(() => window.__runRequests--);
        return realFetch(input, init).then(response => {
          const json = response.json.bind(response);
          response.json = async () => {
            try {
              const data = await json();
              if (input === '/api/run' && window.__holdRunRead) {
                window.__holdRunRead = false;
                window.__heldRun = data.state;
                await new Promise(resolve => { window.__releaseRunRead = resolve; });
              }
              return data;
            } finally { applied(); }
          };
          return response;
        }, error => { applied(); throw error; });
      };
    })()` });
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(`${message}: ${JSON.stringify(await evaluate(`document.querySelector('#run-state')?.textContent`))}`); };
    const headerButton = (label: string) => `[...document.querySelectorAll('header button')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(label)} && b.offsetParent)`;
    const caption = `document.querySelector('#run-state')?.textContent.trim()`;
    // The press acts on the page's startup reads: a press before they land is overwritten by them and the caption stays Ready.
    await navigate(server.url, `document.body.hasAttribute('data-panel-loaded') && !!document.querySelector('nav .proj')`);
    await evaluate(`[...document.querySelectorAll('nav .proj')].find(b => b.textContent.trim().startsWith('Viewer')).click()`);
    await until(`!!${headerButton('Start')} && !${headerButton('Start')}.disabled`, 'the header offers Start');

    const afterPaint = `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`;
    const releaseRead = async () => {
      await evaluate(`window.__releaseRunRead(); delete window.__heldRun`);
      await until(`window.__runRequests === 0`, 'the run snapshot has been delivered');
      await evaluate(afterPaint);
    };
    const run = async (idle: string, lateRead = false) => {
      prepared = Promise.withResolvers<void>(); hostUp = Promise.withResolvers<void>(); launched = Promise.withResolvers<void>();
      await evaluate(SAMPLER);
      await evaluate(`window.__holdRunRead = true; window.__step = 'pressed'; ${headerButton('Start')}.click()`);
      // The sampler records what the press alone shows for two frames before the runner starts.
      await until(`${caption} !== ${JSON.stringify(idle)}`, 'the page shows the press');
      await evaluate(afterPaint);
      prepared.resolve();
      await launched.promise;
      await until(`${caption} === 'Launching'`, 'the panel has the run starting');
      // The host process is up and reports itself, but its page has not drawn a frame.
      await evaluate(`window.__step = 'host up'`);
      // The status line goes out before the runner's phase change, so once Stop is enabled the page has both.
      hostUp.resolve();
      runner.onHostLine(NO_FRAMES);
      await until(`!!${headerButton('Stop')} && !${headerButton('Stop')}.disabled`, 'the page has the host running');
      await until(`!!window.__heldRun`, 'the post-Start run snapshot is held');
      assert.deepEqual(await evaluate(`[window.__heldRun.phase, window.__heldRun.status?.pageFps]`), ['running', null], 'the snapshot predates the first frame');
      if (!lateRead) await releaseRead();
      await evaluate(afterPaint);
      // Send just one frame-rate reading so a subsequent update cannot hide a regression after the snapshot lands.
      await evaluate(`window.__step = 'drawing'`);
      runner.onHostLine(DRAWING);
      await until(`window.__samples.at(-1)?.status === 'Running' && window.__samples.at(-1)?.fps === '60'`, 'the sampler sees Running with the app drawing');
      if (lateRead) await releaseRead();
      const samples = await evaluate(`(cancelAnimationFrame(window.__sampling), window.__samples)`) as { step: string; status: string; fps: string }[];
      const early = samples.filter(s => s.step !== 'drawing' && s.status === 'Running');
      assert.deepEqual(early, [], 'Running waits for the page to draw');
      assert.deepEqual(transitions(samples.map(s => s.status)), [idle, 'Launching', 'Running'], 'Launching comes first and Running follows once');
      assert.ok(samples.filter(s => s.step !== 'drawing').every(s => s.fps === '--'), 'the fps meter is idle while the app launches');
      assert.equal(samples.at(-1)?.fps, '60', 'the live fps stays visible after the snapshot is delivered');
    };

    await run('Ready');
    await evaluate(`${headerButton('Stop')}.click()`);
    await until(`${caption} === 'Stopped' && !!${headerButton('Start')} && !${headerButton('Start')}.disabled && window.__runRequests === 0`, 'the run ended');
    // The previous run's frames must not count, and a late pre-frame answer must not undo the new run's Running caption.
    await run('Stopped', true);
  });
});
