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
import type { HeadsetStatus } from '../src/headset-adb.ts';
import { instantTestPackage, prepareDebugTest } from './helpers/debug-test-preparation.ts';

// Intent: the captain's order for a test that needs installs: see what is missing under Prerequisites, accept its license
// and install it there, then Play, and the test's window shows only the test. A failed install stays on its row.
test('Prerequisites install what the Embedded Headset package test needs before Play, and its window shows only the test', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'prerequisites-ui' });
  const packagers = await discoverPackagers(REPO, workspace), found = packagerFor(packagers, 'headset');
  assert.ok(found?.packager.setupStatus, packagers.problems.join('; '));
  const realStatus = found.packager.setupStatus.bind(found.packager);
  let libraryReady = false, failNext = true;
  const finishInstall = Promise.withResolvers<void>(), running = Promise.withResolvers<void>();
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort(), debugTestPreparation: instantTestPackage(),
    debugTestRunner: async (_run, io) => {
      io.part('offline');
      io.substeps?.({ count: 4, current: 1 });
      io.instruction('reopening the embedded app with Wi-Fi off.', undefined, 'Open the test app in the headset');
      running.resolve();
      await new Promise(resolve => io.signal.addEventListener('abort', resolve, { once: true }));
    },
  });
  const usb: HeadsetStatus['quest'] = { name: 'Quest 3', transport: 'usb' };
  let quest = usb;
  app.panel.headsetStatus = async () => ({ tools: true, quest, reason: quest ? null : 'No Quest is connected over USB.', problem: false });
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
  // The test app package is built and on the Quest already; this test is about the Headset setup rows.
  await prepareDebugTest(app.url, { check: 'headset-package', platform: 'headset', part: 'all', app: 'bundled:ui-kit' });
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
    const pick = (selected: string) => send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol === 'http:') { localStorage.setItem('panel.selected', '${selected}'); sessionStorage.setItem('debug.tests.case', 'headset-package'); }` }) as Promise<{ identifier: string }>;
    const row = (id: string) => `document.querySelector('[aria-label="Before Play"] [data-prerequisite="${id}"]')`;
    const play = `document.querySelector('#test-run-controls .ds-run-button')`;
    const install = `${row('library')}?.querySelector('[data-prerequisite-install]')`;
    // The wrong app: its notice sits right below the App dropdown that fixes it, in Run, and Prerequisites lists only what
    // to install or connect. The right app: no notice.
    const wrong = await pick('bundled:voice-assistant'), notice = `document.querySelector('.ds-notice-row')`;
    await navigate(app.url + 'debug/#test', `!!${notice} && !!${install}`);
    assert.deepEqual(await evaluate(`(() => { const n = ${notice}, text = 'Select UI Kit for the embedded package check.'; return [n.textContent.includes(text), n.closest('.card').querySelector('h2').textContent, !!n.previousElementSibling?.querySelector('[name="test-app"]'), document.querySelectorAll('[aria-label="Before Play"] .ds-notice-row').length, ${play}.dataset.tooltip === text]; })()`),
      [true, 'Run', true, 0, true]);
    await capture('wrong-app');
    await send('Page.removeScriptToEvaluateOnNewDocument', wrong);
    await pick('bundled:ui-kit');
    await navigate(app.url + 'debug/?app=1#test', `!!${install}`);
    assert.equal(await evaluate(`document.querySelectorAll('.ds-notice-row').length`), 0);
    // One line per item, in the page's Before Play list: its name alone on the left, then its button when it has one, then
    // its state pill: the missing one with its license, Install and a yellow Not ready, the rest Ready.
    const rows = `[...document.querySelectorAll('[aria-label="Before Play"] [data-prerequisite]')].map(li => [li.querySelector('.ds-setup-label').textContent, li.querySelector('button')?.textContent ?? null, li.querySelector('.state').textContent + ' ' + li.querySelector('.state').classList[1]])`;
    assert.deepEqual(await evaluate(rows), [
      ['Java JDK', null, 'Ready ok'], ['Android SDK', null, 'Ready ok'], ['Gradle', null, 'Ready ok'], ["Meta's Android Browser Helper", null, 'Ready ok'], ['Packaging library', 'Install', 'Not ready busy'],
      ['Android platform-tools (adb)', null, 'Ready ok'], ['App signing identity', null, 'Ready ok'], ['Test app package', null, 'Ready ok'], ['Test app on the Quest', null, 'Ready ok'],
    ]);
    assert.deepEqual(await evaluate(`[${install}.disabled, ${play}.disabled, ${play}.dataset.tooltip]`), [true, true, 'Install Packaging library first']);
    const heights = await evaluate(`[...new Set([...document.querySelectorAll('[aria-label="Before Play"] > li')].map(li => Math.round(li.getBoundingClientRect().height)))]`) as number[];
    assert.equal(heights.length, 1, `every row keeps one height: ${heights}`);
    // Every pill ends on one right edge, Not ready as Ready; Install, the Hands layer's setup button, is as high as the
    // pills and sits before its row's pill.
    const ends = await evaluate(`[...document.querySelectorAll('[aria-label="Before Play"] [data-prerequisite]')].map(li => { const end = li.querySelector('.state').getBoundingClientRect(); return [Math.round(end.height), Math.round(end.right)].join(); })`) as string[];
    assert.equal(new Set(ends).size, 1, `every pill shares a height and a right edge: ${ends}`);
    assert.deepEqual(await evaluate(`(() => { const button = ${install}.getBoundingClientRect(), pill = ${row('library')}.querySelector('.state').getBoundingClientRect(); return [Math.round(button.height) === Math.round(pill.height), button.right < pill.left]; })()`), [true, true]);
    await capture('one-missing');

    // Folded, the heading counts the rows with a state and names the one state to act on that is not an install.
    const fold = `document.querySelector('[data-collapse="test-prerequisites"]')`;
    const summary = `[...document.querySelectorAll('[data-prerequisite-summary] .state')].map(pill => pill.textContent + ' ' + pill.classList[1]).join(', ')`;
    await evaluate(`${fold}.click()`);
    await wait(`${summary} === '9 of 10 Ready busy' && document.querySelector('#test-prerequisites-body').hidden`);
    await capture('folded-one-missing');
    quest = null;
    await wait(`${summary} === '8 of 10 Ready busy, Disconnected neutral'`);
    await capture('folded-several');
    quest = usb;
    await wait(`${summary} === '9 of 10 Ready busy'`);
    await navigate(app.url + 'debug/?fold=1#test', `!!document.querySelector('[data-prerequisite-summary]')`);
    await wait(`${summary} === '9 of 10 Ready busy' && ${fold}.getAttribute('aria-expanded') === 'false'`);
    await evaluate(`${fold}.click()`);
    await wait(`!!${install}?.getClientRects().length`);

    // Nothing is accepted for the person: Install waits for their own tick. A failed install names its reason on its row.
    await evaluate(`${row('library')}.querySelector('[data-prerequisite-accept]').click()`);
    assert.equal(await evaluate(`${install}.disabled`), false);
    await evaluate(`${install}.click()`);
    const progress = `document.querySelector('dialog[data-ds-rebuild-dialog][open]')`;
    await wait(`!!${progress}?.querySelector('[data-ds-rebuild-close]') && !${progress}.querySelector('[data-ds-rebuild-cancel]:not([hidden])')`);
    await evaluate(`${progress}.querySelector('[data-ds-rebuild-close]').click()`);
    await wait(`${row('library')}?.querySelector('.field-error')?.textContent === "EPERM: operation not permitted, unlink 'resvgjs.win32-x64-msvc.node'"`);
    // The reason sits whole under the row, the name stays alone, and the row reads Retry then a red Failed.
    const failed = `(() => { const li = ${row('library')}, pill = li.querySelector('.state'); return [${install}.textContent, ${play}.disabled, li.querySelector('.ds-setup-label').textContent, pill.textContent + ' ' + pill.classList[1], li.querySelector('.field-error').getBoundingClientRect().top >= pill.getBoundingClientRect().bottom]; })()`;
    assert.deepEqual(await evaluate(failed), ['Retry', true, 'Packaging library', 'Failed err', true]);
    await capture('failed');

    await evaluate(`(() => { const box = ${row('library')}.querySelector('[data-prerequisite-accept]'); if (!box.checked) box.click(); })()`);
    await wait(`!${install}.disabled`);
    await evaluate(`${install}.click()`);
    await wait(`!!${progress} && ${row('library')}?.querySelector('.state')?.textContent === 'Installing'`);
    assert.equal(await evaluate(`${row('library')}.querySelector('.state').classList.contains('run')`), true, 'a running install reads Installing on its row');
    await capture('installing');
    finishInstall.resolve();
    await wait(`!${progress} && ${row('library')}?.querySelector('.state')?.textContent === 'Ready' && !${play}.disabled`);
    assert.equal(await evaluate(`${play}.dataset.tooltip`), 'Start');
    await capture('all-ready');

    // Play wakes an asleep Quest, so Asleep does not hold Play, though it is not counted as ready; Disconnected holds Play, as in Apps.
    await evaluate(`${fold}.click()`);
    await wait(`${summary} === '10 of 10 Ready ok'`);
    await capture('folded-all-ready');
    quest = { ...usb, asleep: true };
    await wait(`${summary} === '9 of 10 Ready busy, Asleep busy'`);
    assert.deepEqual(await evaluate(`[${play}.disabled, ${play}.dataset.tooltip]`), [false, 'Start']);
    await capture('folded-asleep');
    quest = null;
    await wait(`${summary} === '9 of 10 Ready busy, Disconnected neutral'`);
    assert.deepEqual(await evaluate(`[${play}.disabled, ${play}.dataset.tooltip]`), [true, 'No Quest is connected over USB.']);
    await capture('folded-disconnected');
    quest = usb;
    await wait(`${summary} === '10 of 10 Ready ok' && !${play}.disabled`);
    await evaluate(`${fold}.click()`);

    // A test that opens an app lists its test copy on every platform, and choosing Headset adds the Quest's rows.
    const block = `[...document.querySelectorAll('h2')].some(h => h.textContent === 'Prerequisites')`;
    const frame = (condition: string) => evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve(${condition})))`);
    const pickCase = (id: string) => evaluate(`document.querySelector('nav[aria-label="Case catalog"] [data-case="${id}"]').click()`);
    const pickPlatform = (name: string) => evaluate(`[...document.querySelectorAll('.platform-options button')].find(button => button.textContent === '${name}').click()`);
    await pickCase('launch');
    await pickPlatform('Browser');
    await wait(`${block} && !!${row('app-copy')} && !${row('platform-tools')}`);
    await capture('launch-browser');
    await pickPlatform('Headset');
    assert.equal(await frame(block), true);
    await wait(`${row('platform-tools')}?.querySelector('.state')?.textContent === 'Ready'`);
    await pickPlatform('Desktop');
    await wait(`!!${row('app-copy')} && !${row('platform-tools')}`);
    await pickCase('headset-package');
    await wait(`!${play}.disabled`);

    // Play: the window shows the test's own step and its dots, with no install, license or setup row.
    await evaluate(`document.querySelector('[aria-label="Test steps"] button[aria-label="Open with Wi-Fi off"]').click()`);
    await wait(`!${play}.disabled`);
    await evaluate(`${play}.click()`);
    await running.promise;
    const modal = `document.querySelector('dialog[open][aria-labelledby="test-run-title"]')`;
    await wait(`${modal}?.querySelector('.ds-dialog-title')?.textContent === 'Open with Wi-Fi off' && ${modal}.querySelector('.ds-dialog-instruction')?.textContent === 'Reopening without Wi-Fi'`);
    assert.deepEqual(await evaluate(`[${modal}.querySelectorAll('input[type=checkbox], [data-prerequisite], [data-package-install]').length, /licen[cs]e|Install/.test(${modal}.textContent)]`), [0, false]);
    await capture('test-window');
    await viewport(1024, 800, 2);
    await capture('test-window-headset');
  });
});
