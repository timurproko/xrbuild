// Opt-in real CEF/native-picker tests. No fake production host capability is enrolled.
// Intent: openspec/specs/packaged-prerequisites/spec.md, the trusted-dialog requirement and its native-fixture
// scenario "Picker and external help".
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { assertIsolatedWindowsDesktop } from './isolated-windows.ts';

const explicitExecutable = process.env.XRB_TEST_PREREQUISITE_DIALOG;
const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
test('native trusted shared dialog, local picker, Done, owned close cancellation and declared help', { skip: !explicitExecutable && !workspace, timeout: 120000 }, async t => {
  await assertIsolatedWindowsDesktop();
  const executable = explicitExecutable ?? path.join((await resolvedHostPaths(path.resolve(import.meta.dirname, '../../..'), path.resolve(workspace!))).releaseDir, 'prerequisite-dialog-tests.exe');
  assert.ok(process.env.XRB_TEST_ROOT, 'explicit task-owned scratch is required');
  assert.ok(process.env.XRB_TEST_PREREQUISITE_WORKER, 'the real contained fixture worker is required');
  const root = await temporaryDirectory(t, { prefix: 'native-dialog' });
    const bundle = await buildPrerequisiteResources();
    const prerequisite = { ...surfacePrerequisite(), resources: { view: 'prerequisites/index.html', module: 'prerequisites/setup.mjs', files: bundle.hashes } };
    await fs.mkdir(path.join(root, 'runtime/prerequisites'), { recursive: true });
    for (const [file, text] of Object.entries(bundle.files)) await fs.writeFile(path.join(root, 'runtime/prerequisites', file), text);
    await fs.writeFile(path.join(root, 'input.zip'), 'neutral');
    // Windows' legacy picker opens Documents instead of any folder inside its process's temporary directory, and a
    // managed run points TEMP at the run root that also holds the harness's injected Downloads and Documents.
    const harnessTemp = path.join(root, 'harness-temp');
    await fs.mkdir(harnessTemp);
    const worker = await fs.readFile(process.env.XRB_TEST_PREREQUISITE_WORKER!);
    await fs.mkdir(path.join(root, 'runtime/hand-mesh/engine'), { recursive: true });
    await fs.writeFile(path.join(root, 'runtime/hand-mesh/engine/tool.exe'), worker);
    const files = [{ file: 'engine/tool.exe', sha256: createHash('sha256').update(worker).digest('hex') }];
    // The first case must pass both real native declaration reparses (Store and Dialog),
    // then select/install through the actual shared packaged view, not a stub template.
    for (const action of ['install-help', 'help-ui', 'help', 'help-absent', 'help-stale', 'install', 'documents', 'cancelled', 'closed', 'forged-done', 'hidden', 'escape-running', 'window-close', 'quit', 'navigated', 'security', 'choose-cancelled', 'replace-cancelled', 'oversized', 'invalid', 'progress-flood']) {
      const config = path.join(root, 'config.json');
      await fs.writeFile(path.join(root, 'input.zip'), action === 'invalid' ? 'invalid' : 'neutral');
      const declared = ['install-help', 'help-ui', 'help', 'help-stale'].includes(action)
        ? { ...prerequisite, helpLink: { text: 'Download here', url: 'https://example.org/models?version=1#archive' } }
        : prerequisite;
      await fs.writeFile(config, JSON.stringify({ root, files, prerequisite: action === 'oversized' ? { ...declared, limits: { ...declared.limits, archiveBytes: 1 } } : action === 'progress-flood' ? { ...declared, install: { ...declared.install, args: ['--convert-flood', ...declared.install.args.slice(1)] } } : ['cancelled', 'hidden', 'escape-running', 'window-close', 'quit'].includes(action) ? { ...declared, install: { ...declared.install, args: ['--convert-wait', ...declared.install.args.slice(1)] } } : declared, action, theme: action === 'cancelled' ? 'dark' : 'light' }));
      const result = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
        const child = spawn(executable!, [config], { env: { ...process.env, TEMP: harnessTemp, TMP: harnessTemp }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, killSignal: 'SIGTERM' });
        let output = '';
        child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
        child.once('error', reject); child.once('exit', code => resolve({ code, output }));
      });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT!, `shared-native-${action}.log`), result.output);
      assert.equal(result.code, 0, `${action}: ${result.output}`);
      assert.match(result.output, /passed/);
    }
});
