import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { installPlatformTools, installedPlatformTools, PLATFORM_TOOLS } from '../../../embedded/plugins/platform-headset/packager/src/install.mjs';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';

// Intent: the Embedded Headset package test uses the same Setup licence and Install press, resumes the same run, and names a later failure.
test('Embedded Headset package installs on press and resumes through the test window', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-headset-setup-browser' });
  const config = path.join(workspace, 'config/plugins/platform-headset');
  const platformTools = path.join(config, 'tools', `platform-tools-${PLATFORM_TOOLS.version}`);
  const record = path.join(config, 'installed.json');
  const context = { core: REPO, workspace, plugin: { id: 'platform-headset', sourceRoot: path.join(REPO, 'embedded/plugins/platform-headset') },
    config: { file: path.join(config, 'config.json'), values: {} } };
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort(),
    debugTestRunner: async (_run, io) => {
      await io.prepareHeadsetPackage?.({ id: 'dev.embeddedcheck.app', title: 'Embedded Check', version: '1.0.0' });
      io.instruction('building the embedded test package. This part cannot be cut short.', 'Build the headset package');
      throw new Error("Headset package did not finish: Meta's Android Browser Helper is missing or fails its pin; use Headset Setup to install or repair it.");
    },
  });
  app.panel.packagers = { found: [{ dir: REPO, packager: {
    name: 'headset', label: 'Headset', target: 'webxr', identityFields: [], validate: () => [],
    async setupStatus() {
      const ready = !!await installedPlatformTools(context);
      return { state: ready ? 'ready' : 'setup-required', steps: [{ id: 'platform-tools', label: 'Android platform-tools (adb)',
        state: ready ? 'ready' : 'missing', installable: true, termsUrl: PLATFORM_TOOLS.license }] };
    },
    async setup({ log, signal }) {
      // Substitute unpacked tool bytes, not readiness or the receipt the shared job verifies.
      await fs.mkdir(platformTools, { recursive: true });
      await fs.writeFile(path.join(platformTools, process.platform === 'win32' ? 'adb.exe' : 'adb'), 'Not executed by this check');
      await installPlatformTools(context, { log, signal, extract: () => assert.fail('No vendor archive is needed'), fetchImpl: () => assert.fail('No download is needed') });
    },
    async build() { throw new Error('No package or device is needed to exercise the Setup window'); },
  } }], problems: [] };
  t.after(() => app.close());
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
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(app.url + 'debug/#test', `!!${modal}?.querySelector('[data-package-install="platform-tools"]')`);
    assert.equal(await evaluate(`${install}.disabled`), true);
    assert.equal((await post('headset-setup', { run: id, step: 'platform-tools', acceptTerms: false })).status, 409);
    await evaluate(`${modal}.querySelector('[data-package-accept="platform-tools"]').click()`);
    assert.equal(await evaluate(`${install}.disabled`), false);
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    // Refuse the inline request once to exercise the fallback without changing Setup or the server's admission rules.
    await evaluate(`(() => {
      const fetch = window.fetch;
      window.fetch = (url, options) => {
        if (url !== '/api/debug/tests/headset-setup') return fetch(url, options);
        window.fetch = fetch;
        return Promise.resolve(new Response(JSON.stringify({ error: 'Refresh Headset Setup.' }), { status: 409 }));
      };
    })()`);
    await evaluate(`${install}.click()`);
    const wait = async (condition: string) => {
      for (const end = Date.now() + 15000; Date.now() < end;) {
        if (await evaluate(condition)) return;
        await sleep(50);
      }
      assert.fail(condition);
    };
    await wait(`document.querySelector('#job-progress').open && !document.querySelector('#job-progress-close').hidden`);
    await evaluate(`document.querySelector('#job-progress-close').click()`);
    const fallback = `Array.from(${modal}.querySelectorAll('button')).find(b => b.textContent === 'Open Headset Setup')`;
    await wait(`!!${fallback}`);
    await evaluate(`${fallback}.click()`);
    const list = `document.querySelector('dialog[data-package-setup][open]')`;
    const fallbackInstall = `${list}.querySelector('[data-package-install="platform-tools"]')`;
    await wait(`!!${list}?.querySelector('[data-package-accept="platform-tools"]') && !${list}.querySelector('[data-package-accept="platform-tools"]').disabled`);
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    await evaluate(`${list}.querySelector('[data-package-accept="platform-tools"]').click()`);
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    await evaluate(`${fallbackInstall}.click()`);
    for (const end = Date.now() + 20000; Date.now() < end;) {
      if (await evaluate(`${modal}?.querySelector('.ds-dialog-instruction')?.textContent === 'The Android Browser Helper is missing or changed' && !document.querySelector('#job-progress').open`)) break;
      await sleep(50);
    }
    assert.equal(await evaluate(`${modal}?.querySelector('.ds-dialog-instruction')?.textContent`), 'The Android Browser Helper is missing or changed');
    assert.equal(await evaluate(`document.querySelector('#job-progress').open`), false);
    assert.equal(await evaluate(`!!${list}`), false);
    assert.equal((await state()).active?.id, id);
    assert.equal((await state()).active?.preparation?.current, 2);
    assert.equal((await state()).active?.attempt, 1);
    assert.equal(app.panel.jobs.list().filter(job => job.kind === 'packager-setup' && job.state === 'done').length, 1);
    assert.equal(JSON.parse(await fs.readFile(record, 'utf8')).platformTools.path, platformTools);
  });
  assert.equal((await post('stop', { run: id })).status, 200);
});
