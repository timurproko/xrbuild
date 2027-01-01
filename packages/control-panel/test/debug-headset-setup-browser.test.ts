import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { discoverPackagers, packagerFor } from '../src/packagers.ts';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Intent: the captain's order for a test that needs installs: see what is missing under Prerequisites, accept its license
// and install it there, then Play, and the test's window shows only the test. A failed install stays on its row.
test('Prerequisites install what the Embedded Headset package test needs before Play, and its window shows only the test', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'prerequisites-ui' });
  const packagers = await discoverPackagers(REPO, workspace), found = packagerFor(packagers, 'headset');
  assert.ok(found?.packager.setupStatus, packagers.problems.join('; '));
  const realStatus = found.packager.setupStatus.bind(found.packager);
  let libraryReady = false, failNext = true;
  const finishInstall = Promise.withResolvers<void>(), running = Promise.withResolvers<void>();
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort(),
    debugTestRunner: async (_run, io) => {
      io.part('offline');
      io.substeps?.({ count: 4, current: 1 });
      io.instruction('reopening the embedded app with Wi-Fi off.', undefined, 'Open the test app in the headset');
      running.resolve();
      await new Promise(resolve => io.signal.addEventListener('abort', resolve, { once: true }));
    },
  });
  app.panel.headsetStatus = async () => ({ tools: true, quest: { name: 'Quest 3', transport: 'usb' }, reason: null, problem: false });
  // Every Headset setup row as the packager names it, ready but the Packaging library, whose install fails once.
  found.packager = { ...found.packager,
    async setupStatus(options) {
      const steps = ((await realStatus(options)).steps ?? []).map(step => step.id !== 'library' || libraryReady ? { id: step.id, label: step.label, state: 'ready' as const }
        : { ...step, state: 'missing' as const, installable: true, termsUrl: 'https://example.com/packaging-library-license' });
      return { state: steps.every(step => step.state === 'ready') ? 'ready' : 'setup-required', steps };
    },
    async setup({ step }) {
      assert.equal(step, 'library');
      if (failNext) { failNext = false; throw new Error("EPERM: operation not permitted, unlink 'C:\\Users\\someone\\toolchain\\node_modules\\@resvg\\resvgjs.win32-x64-msvc.node'"); }
      await finishInstall.promise;
      libraryReady = true;
    },
  };
  app.panel.packagers = packagers;
  onTeardown(t, () => { finishInstall.resolve(); return app.close(); });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const proof = process.env.XRB_PROOF_DIR;
    const viewport = (width: number, height: number, deviceScaleFactor = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor });
    const capture = async (name: string) => {
      if (!proof) return;
      await evaluate(`(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); })()`);
      await fs.mkdir(proof, { recursive: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(proof, `prerequisites-${name}.png`), Buffer.from(data, 'base64'));
    };
    const wait = async (condition: string) => {
      for (const end = Date.now() + 15000; Date.now() < end;) {
        if (await evaluate(condition)) return;
        await sleep(50);
      }
      assert.fail(condition);
    };
    await viewport(1280, 900);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol === 'http:') { localStorage.setItem('panel.selected', 'bundled:ui-kit'); sessionStorage.setItem('debug.tests.case', 'headset-package'); }` });
    const row = (id: string) => `document.querySelector('[aria-label="Before Play"] [data-prerequisite="${id}"]')`;
    const play = `document.querySelector('#test-run-controls .ds-run-button')`;
    const install = `${row('library')}?.querySelector('[data-prerequisite-install]')`;
    await navigate(app.url + 'debug/#test', `!!${install}`);
    // One line per item, in the page's Before Play list: the missing one with its license and Install, the rest Ready.
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[aria-label="Before Play"] [data-prerequisite]')].map(li => [li.querySelector('.ds-setup-label').textContent, li.querySelector('.state, button')?.textContent])`), [
      ['Java JDK', 'Ready'], ['Android SDK', 'Ready'], ['Gradle', 'Ready'], ["Meta's Android Browser Helper", 'Ready'], ['Packaging library', 'Install'],
      ['Android platform-tools (adb)', 'Ready'], ['App signing identity', 'Ready'],
    ]);
    assert.deepEqual(await evaluate(`[${install}.disabled, ${play}.disabled, ${play}.dataset.tooltip]`), [true, true, 'Install Packaging library first']);
    const heights = await evaluate(`[...new Set([...document.querySelectorAll('[aria-label="Before Play"] > li')].map(li => Math.round(li.getBoundingClientRect().height)))]`) as number[];
    assert.equal(heights.length, 1, `every row keeps one height: ${heights}`);
    await capture('one-missing');

    // Nothing is accepted for the person: Install waits for their own tick. A failed install names its reason on its row.
    await evaluate(`${row('library')}.querySelector('[data-prerequisite-accept]').click()`);
    assert.equal(await evaluate(`${install}.disabled`), false);
    await evaluate(`${install}.click()`);
    const progress = `document.querySelector('dialog[data-ds-rebuild-dialog][open]')`;
    await wait(`!!${progress}?.querySelector('[data-ds-rebuild-close]') && !${progress}.querySelector('[data-ds-rebuild-cancel]:not([hidden])')`);
    await evaluate(`${progress}.querySelector('[data-ds-rebuild-close]').click()`);
    await wait(`${row('library')}?.querySelector('.field-error')?.textContent === "EPERM: operation not permitted, unlink 'resvgjs.win32-x64-msvc.node'"`);
    assert.deepEqual(await evaluate(`[${install}.textContent, ${play}.disabled]`), ['Retry', true]);
    await capture('failed');

    await evaluate(`(() => { const box = ${row('library')}.querySelector('[data-prerequisite-accept]'); if (!box.checked) box.click(); })()`);
    await wait(`!${install}.disabled`);
    await evaluate(`${install}.click()`);
    await wait(`!!${progress}`);
    finishInstall.resolve();
    await wait(`!${progress} && ${row('library')}?.querySelector('.state')?.textContent === 'Ready' && !${play}.disabled`);
    assert.equal(await evaluate(`${play}.dataset.tooltip`), 'Start');
    await capture('all-ready');

    // A test that needs nothing shows no Prerequisites block, heading included, and choosing a platform shows or hides it at once.
    const block = `[...document.querySelectorAll('h2')].some(h => h.textContent === 'Prerequisites')`;
    const frame = (condition: string) => evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve(${condition})))`);
    const pickCase = (id: string) => evaluate(`[...document.querySelectorAll('nav[aria-label="Case catalog"] code')].find(code => code.textContent === '${id}').closest('button').click()`);
    const pickPlatform = (name: string) => evaluate(`[...document.querySelectorAll('.platform-options button')].find(button => button.textContent === '${name}').click()`);
    await pickCase('launch');
    await pickPlatform('Browser');
    assert.equal(await frame(`${block} || !document.querySelector('[aria-label="Test steps"] button[aria-label="Open app"]')`), false);
    await sleep(500);
    assert.equal(await evaluate(block), false, 'still no block once its needs were read');
    await capture('launch-browser');
    await pickPlatform('Headset');
    assert.equal(await frame(block), true);
    await wait(`${row('platform-tools')}?.querySelector('.state')?.textContent === 'Ready'`);
    await pickPlatform('Desktop');
    assert.equal(await frame(block), false);
    await pickCase('headset-package');
    await wait(`!${play}.disabled`);

    // Play: the window shows the test's own step and its dots, with no install, license or setup row.
    await evaluate(`document.querySelector('[aria-label="Test steps"] button[aria-label="Open with Wi-Fi off"]').click()`);
    await evaluate(`${play}.click()`);
    await running.promise;
    const modal = `document.querySelector('dialog[open][aria-labelledby="test-run-title"]')`;
    await wait(`${modal}?.querySelector('.ds-dialog-instruction')?.textContent === 'Open the test app in the headset'`);
    assert.deepEqual(await evaluate(`[${modal}.querySelectorAll('input[type=checkbox], [data-prerequisite], [data-package-install]').length, /licen[cs]e|Install/.test(${modal}.textContent)]`), [0, false]);
    await capture('test-window');
    await viewport(1024, 800, 2);
    await capture('test-window-headset');
  });
});
