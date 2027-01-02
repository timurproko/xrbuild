import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Every frame from before Run to after Stop, what the Run card's two switches show.
const SAMPLER = `window.__samples = []; (function tick() {
  const perspective = document.querySelector('#act-flat');
  const fullscreen = [...document.querySelectorAll('input[role=switch]')].find(i => /Fullscreen/.test(document.getElementById(i.getAttribute('aria-labelledby'))?.textContent ?? ''));
  window.__samples.push({ perspective: perspective ? perspective.checked : null, fullscreen: fullscreen ? fullscreen.checked : null });
  window.__sampling = requestAnimationFrame(tick); })();`;
const transitions = (values: unknown[]) => values.filter((v, i) => i === 0 || v !== values[i - 1]);

test('Run on a 3D display with a saved Run preset and Dev server starts with the switches the person set and never changes them', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  // A fixture core with an inert host executable: the run never needs a native build, here or in CI.
  const root = await temporaryDirectory(t, { prefix: 'run-start-switches' }), repo = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(path.join(repo, 'native/host/build/Release'), { recursive: true });
  await fs.writeFile(path.join(repo, 'native/host/build/Release/app-host.exe'), 'inert host; start intercepted');
  const project = path.join(workspace, 'projects/Apps/ascendis');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  // The person's setup: Desktop, a 3D display (SR Display), saved Fullscreen off (the display forces it on), Dev server.
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Ascendis', kind: 'app', entry: 'dist', scripts: { build: 'build', dev: 'dev' }, display: 'stereo-panel', inputs: ['mouse', 'keyboard'], fullscreen: false }));
  await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ name: 'ascendis', private: true, scripts: { build: 'vite build', dev: 'vite' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Ascendis</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  const panel = server.panel as any, runner = panel.runner;
  panel.packagers = { found: [], problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.preparationNeeded = async () => false;
  // The 3D display's plugin counts as built, as on the person's machine.
  panel.missingPlugins = async () => [];
  panel.nativeProviders = async () => ({ providers: [{ role: 'display', name: 'stereo-panel', kind: 'plugin', available: true, label: 'SR Display' }], error: null, rejected: [] });
  // The native launch is the one stand-in: it records what the panel asked the host for, then runs like a host does.
  const starts: { flat: boolean; mode: string; hostArgs: string[] }[] = [];
  runner.start = async (req: any) => {
    starts.push({ flat: req.flat, mode: req.mode, hostArgs: req.hostArgs ?? [] });
    runner.set({ projectId: req.projectId, projectName: req.projectName, mode: req.mode, flat: !!req.flat, phase: 'starting', startedMs: Date.now(), switchable: false, switchView: !!req.switchView });
    setTimeout(() => runner.set({ phase: 'running', switchable: true }), 600);
  };
  runner.stop = async () => { runner.set({ phase: 'idle', projectId: null, startedMs: null }); };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  // Their Run preset for the 3D display, with the same values.
  const client = runSettingsClient(server.url);
  await client.addPreset('ascendis', 'desktop', 'Stereo wall', { general: { display: 'provider:stereo-panel', inputs: ['mouse', 'keyboard'], fullscreen: true, perspective: true } });
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    await navigate(server.url, `!!document.querySelector('nav .proj')`);
    await evaluate(`[...document.querySelectorAll('nav .proj')].find(b => b.textContent.trim().startsWith('Ascendis')).click()`);
    await until(`!!document.querySelector('#act-flat') && !!document.querySelector('#act-dev')`, 'the Run card renders');
    await evaluate(`(() => { const dev = document.querySelector('#act-dev'); if (!dev.checked) dev.click(); })()`);
    // Choose their saved Run preset from the Settings header menu, as the person had it.
    const menu = `document.querySelector('.component-settings-card .run-presets')`;
    await until(`!!${menu}?.querySelector('[data-presets-button]:not(:disabled)') && ${menu}.querySelector('[data-presets-button]').classList.contains('ds-presets-custom')`, 'the menu shows Custom values before one is chosen');
    await evaluate(`${menu}.querySelector('[data-presets-button]').click()`);
    await until(`[...${menu}.querySelectorAll('[data-preset-id]')].some(e => e.textContent.trim() === 'Stereo wall')`, 'the menu offers the preset');
    await evaluate(`[...${menu}.querySelectorAll('[data-preset-id]')].find(e => e.textContent.trim() === 'Stereo wall').click()`);
    await until(`!${menu}.querySelector('[data-presets-button]').classList.contains('ds-presets-custom') && document.querySelector('#act-dev').checked`, 'the preset and Dev server are chosen');
    await sleep(300);
    const projection = `document.querySelector('#act-flat[data-run-inverted]')`;
    const hint = 'Camera projection is perspective when on and orthographic (flat) when off.';
    assert.equal(await evaluate(`document.getElementById(${projection}.getAttribute('aria-labelledby')).textContent`), 'Camera');
    assert.equal(await evaluate(`${projection}.nextElementSibling.textContent`), 'Perspective');
    assert.equal(await evaluate(`${projection}.closest('.ds-switch').dataset.dsTooltipTitle`), hint);
    await evaluate(SAMPLER);
    assert.equal(await evaluate(`document.querySelector('header .ds-run-button').dataset.tooltip`), 'Start', 'the run dock names the available action');
    await evaluate(`[...document.querySelectorAll('header button')].find(b => b.getAttribute('aria-label') === 'Start' && b.offsetParent).click()`);
    await until(`!!document.querySelector('[data-run-locked]')`, 'the page shows the app starting');
    // Asked for: "i dont need this tootlip on tabs". The Platform tabs lock while the app starts, with no tooltip.
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#detail [data-choice]')].map(b => [b.textContent.trim(), b.disabled, b.title, b.closest('[data-tooltip]')?.dataset.tooltip ?? ''])`),
      [['Desktop', true, '', '']], 'this Desktop-only app shows one Platform tab');
    for (let i = 0; i < 40 && runner.state().phase !== 'running'; i++) await sleep(50);
    await sleep(600);
    await until(`document.querySelector('header .ds-run-button')?.getAttribute('aria-label') === 'Stop'`, 'the header offers Stop: ' + JSON.stringify({ starts, state: runner.state() }) + await evaluate(`[...document.querySelectorAll('dialog[open], .ds-toast')].map(d => d.textContent.replace(/\\s+/g, ' ').slice(0, 200)).join(' || ')`) + await evaluate(`document.querySelector('header .ds-run-button')?.outerHTML.slice(0, 160)`));
    assert.equal(await evaluate(`${projection}.closest('.ds-switch').dataset.dsTooltipTitle`), hint, 'the live switch keeps the projection hint');
    assert.equal(await evaluate(`document.querySelector('header .ds-run-button').dataset.tooltip`), 'Stop Ascendis', 'the run dock names the action and the running app');
    await evaluate(`document.querySelector('header .ds-run-button').click()`);
    await until(`!document.querySelector('[data-run-locked]')`, 'the page shows the app stopped');
    await sleep(400);
    const samples = await evaluate(`(cancelAnimationFrame(window.__sampling), window.__samples)`) as { perspective: boolean; fullscreen: boolean }[];
    assert.equal(starts.length, 1, 'Run started the app once');
    assert.equal(starts[0].mode, 'dev', 'the run uses the Dev server');
    assert.equal(starts[0].flat, false, 'Perspective on starts the app in 3D, not flat');
    assert.ok(starts[0].hostArgs.includes('--camera-projection=perspective') && !starts[0].hostArgs.includes('--view=2d'), `the host starts in 3D (${starts[0].hostArgs.filter(a => /projection|view=/.test(a)).join(' ')})`);
    assert.deepEqual(transitions(samples.map(s => s.perspective)), [true], 'Perspective stays on before, while starting, while running and after Stop');
    assert.deepEqual(transitions(samples.map(s => s.fullscreen)), [true], 'Fullscreen (forced by the 3D display) stays on throughout');
  });
});
