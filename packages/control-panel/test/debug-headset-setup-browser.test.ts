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
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';

// Intent: the Embedded Headset package test uses the same Setup licence and Install press, resumes the same run, and names a later failure.
test('Embedded Headset package installs on press and resumes through the test window', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'headset-setup-ui' });
  const config = path.join(workspace, 'config/plugins/platform-headset');
  const platformTools = path.join(config, 'tools', 'platform-tools-fixture');
  const record = path.join(config, 'installed.json');
  const packagers = await discoverPackagers(REPO, workspace);
  const found = packagerFor(packagers, 'headset');
  assert.ok(found?.packager.setupStatus, packagers.problems.join('; '));
  const realStatus = found.packager.setupStatus.bind(found.packager);
  const finishInstall = Promise.withResolvers<void>();
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort(),
    debugTestRunner: async (_run, io) => {
      await io.prepareHeadsetPackage?.({ id: 'dev.embeddedcheck.app', title: 'Embedded Check', version: '1.0.0' });
      io.instruction('building the embedded test package. This part cannot be cut short.', 'Build the headset package');
      throw new Error("Headset package did not finish: Meta's Android Browser Helper is missing or fails its pin; use Headset Setup to install or repair it.");
    },
  });
  app.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  found.packager = { ...found.packager,
    async setupStatus() {
      const row = (await realStatus()).steps?.find(step => step.id === 'platform-tools');
      assert.ok(row);
      return { state: row.state === 'ready' ? 'ready' : 'setup-required', steps: [{ ...row, installable: true }] };
    },
    async setup({ signal }) {
      // Record disposable tool bytes instead of downloading or executing adb. Status still checks the real receipt.
      signal?.throwIfAborted();
      await Promise.race([finishInstall.promise, new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      })]);
      signal?.throwIfAborted();
      await fs.mkdir(platformTools, { recursive: true });
      await fs.writeFile(path.join(platformTools, process.platform === 'win32' ? 'adb.exe' : 'adb'), 'Not executed by this check');
      await fs.writeFile(record, JSON.stringify({ platformTools: { version: 'fixture', path: platformTools } }));
    },
    async build() { throw new Error('No package or device is needed to exercise the Setup window'); },
  };
  app.panel.packagers = packagers;
  onTeardown(t, () => { finishInstall.resolve(); return app.close(); });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  const post = (route: string, body: object) => fetch(`${app.url}api/debug/tests/${route}`, {
    method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const state = async () => (await (await fetch(app.url + 'api/debug/tests')).json()) as TestState;
  const started = await post('start', { check: 'headset-package', part: 'offline', platform: 'headset', app: 'bundled:ui-kit' });
  assert.equal(started.status, 202);
  const { id } = await started.json() as CheckRun;
  const modal = `document.querySelector('dialog[open][aria-labelledby="test-run-title"]')`;
  const install = `${modal}.querySelector('[data-package-install="platform-tools"]')`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const proof = process.env.XRB_PROOF_DIR;
    const viewport = (width: number, height: number) => send('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 });
    const capture = async (name: string) => {
      if (!proof) return;
      await evaluate(`(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); })()`);
      await fs.mkdir(proof, { recursive: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(proof, `headset-setup-${name}.png`), Buffer.from(data, 'base64'));
    };
    if (proof) await viewport(1200, 900);
    await navigate(app.url + 'debug/#test', `!!${modal}?.querySelector('[data-package-install="platform-tools"]')`);
    assert.equal(await evaluate(`${install}.disabled`), true);
    if (proof) {
      await capture('waiting');
      await viewport(390, 844);
      await capture('waiting-narrow');
      await viewport(1200, 900);
    }
    assert.equal((await post('headset-setup', { run: id, step: 'platform-tools', acceptTerms: false })).status, 409);
    await evaluate(`${modal}.querySelector('[data-package-accept="platform-tools"]').click()`);
    assert.equal(await evaluate(`${install}.disabled`), false);
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    const wait = async (condition: string) => {
      for (const end = Date.now() + 15000; Date.now() < end;) {
        if (await evaluate(condition)) return;
        await sleep(50);
      }
      assert.fail(condition);
    };
    const progress = `document.querySelector('dialog[data-ds-rebuild-dialog][open]')`;
    const cancel = `${progress}?.querySelector('[data-ds-rebuild-cancel]')`;
    await evaluate(`${install}.click()`);
    await wait(`!!${cancel} && !${cancel}.disabled`);
    await capture('installing');
    await evaluate(`${cancel}.click()`);
    await wait(`!${progress} && !!${install} && !${install}.disabled`);
    assert.equal(app.panel.jobs.list().filter(job => job.kind === 'packager-setup' && job.state === 'cancelled').length, 1);
    assert.equal((await state()).active?.preparation?.current, 0);
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    // Refuse the next inline request to exercise the fallback without changing the server's admission rules.
    await evaluate(`(() => {
      const fetch = window.fetch;
      window.fetch = (url, options) => {
        if (url !== '/api/debug/tests/headset-setup') return fetch(url, options);
        window.fetch = fetch;
        return Promise.resolve(new Response(JSON.stringify({ error: 'Refresh Headset Setup.' }), { status: 409 }));
      };
    })()`);
    await evaluate(`${install}.click()`);
    const fallback = `Array.from(${modal}.querySelectorAll('button')).find(b => b.textContent === 'Open Headset Setup')`;
    await wait(`!!${fallback}`);
    await evaluate(`${fallback}.click()`);
    const list = `document.querySelector('dialog[data-package-setup][open]')`;
    const fallbackInstall = `${list}.querySelector('[data-package-install="platform-tools"]')`;
    await wait(`!!${list}?.querySelector('[data-package-accept="platform-tools"]') && !${list}.querySelector('[data-package-accept="platform-tools"]').disabled`);
    await capture('checklist');
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    await evaluate(`${list}.querySelector('[data-package-accept="platform-tools"]').click()`);
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    await evaluate(`${fallbackInstall}.click()`);
    await wait(`!!${cancel} && !${cancel}.disabled`);
    finishInstall.resolve();
    await wait(`${modal}?.querySelector('.ds-dialog-instruction')?.textContent === 'The Android Browser Helper is missing or changed' && !${progress}`);
    assert.equal(await evaluate(`!!${list}`), false);
    await capture('later-failure');
    assert.equal((await state()).active?.id, id);
    assert.equal((await state()).active?.preparation?.current, 2);
    assert.equal((await state()).active?.attempt, 1);
    assert.equal(app.panel.jobs.list().filter(job => job.kind === 'packager-setup' && job.state === 'done').length, 1);
    assert.equal(JSON.parse(await fs.readFile(record, 'utf8')).platformTools.path, platformTools);
  });
  assert.equal((await post('stop', { run: id })).status, 200);
});
