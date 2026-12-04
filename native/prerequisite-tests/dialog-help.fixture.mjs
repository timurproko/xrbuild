// Real CEF bridge checks with an injected native opener, never an external browser.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { buildPrerequisiteResources } from '../../packages/control-panel/src/prerequisite-resources.ts';
import { surfacePrerequisite } from '../../packages/control-panel/test/user-prerequisite.fixture.ts';
import { resolvedHostPaths } from '../../packages/control-panel/src/host-artifacts.ts';
import { assertIsolatedWindowsDesktop } from '../../packages/control-panel/test/isolated-windows.ts';
await assertIsolatedWindowsDesktop();
const [explicitExecutable, explicitWorker, explicitScratch] = process.argv.slice(2);
const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
const executable = explicitExecutable ?? process.env.XRB_TEST_PREREQUISITE_DIALOG ?? (workspace
  ? path.join((await resolvedHostPaths(path.resolve(import.meta.dirname, '../..'), path.resolve(workspace))).releaseDir, 'prerequisite-dialog-tests.exe')
  : undefined);
const workerFile = explicitWorker ?? process.env.XRB_TEST_PREREQUISITE_WORKER;
const scratch = explicitScratch ?? process.env.XRB_TEST_ROOT;
assert.ok(executable && workerFile && scratch, 'supply freshly built dialog harness, contained worker and task-owned output folder');
await fs.mkdir(scratch, { recursive: true });
const root = await fs.mkdtemp(path.join(scratch, 'native-help-'));
try {
  const bundle = await buildPrerequisiteResources();
  const prerequisite = { ...surfacePrerequisite(), resources: { view: 'prerequisites/index.html', module: 'prerequisites/setup.mjs', files: bundle.hashes } };
  await fs.mkdir(path.join(root, 'runtime/prerequisites'), { recursive: true });
  for (const [file, text] of Object.entries(bundle.files)) await fs.writeFile(path.join(root, 'runtime/prerequisites', file), text);
  const worker = await fs.readFile(workerFile);
  await fs.mkdir(path.join(root, 'runtime/hand-mesh/engine'), { recursive: true });
  await fs.writeFile(path.join(root, 'runtime/hand-mesh/engine/tool.exe'), worker);
  const files = [{ file: 'engine/tool.exe', sha256: createHash('sha256').update(worker).digest('hex') }];
  for (const action of ['help', 'help-absent', 'help-stale']) {
    const config = path.join(root, 'config.json');
    const helpLink = action === 'help-absent' ? {} : { helpLink: { text: 'Download here', url: 'https://example.org/models?version=1#archive' } };
    await fs.writeFile(config, JSON.stringify({ root, files, prerequisite: { ...prerequisite, ...helpLink }, action, theme: 'light' }));
    const result = await new Promise((resolve, reject) => {
      const child = spawn(executable, [config], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 });
      let output = '';
      child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
      child.once('error', reject); child.once('exit', code => resolve({ code, output }));
    });
    await fs.writeFile(path.join(scratch, `${action}.log`), result.output);
    assert.equal(result.code, 0, `${action}: ${result.output}`);
    assert.match(result.output, /passed/);
    console.log(`${action}: passed`);
  }
} finally { await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
