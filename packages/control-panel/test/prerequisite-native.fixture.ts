// Opt-in real CEF/native-picker tests. No fake production host capability is enrolled.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

const executable = process.env.XRB_TEST_PREREQUISITE_DIALOG;
test('native trusted shared dialog, local picker, Done, Cancel and hide', { skip: !executable, timeout: 120000 }, async () => {
  assert.ok(process.env.XRB_TEST_ROOT, 'explicit task-owned scratch is required');
  const root = await fs.mkdtemp(path.join(path.resolve(process.env.XRB_TEST_ROOT!), 'native-dialog-'));
  try {
    const bundle = await buildPrerequisiteResources();
    const prerequisite = { ...surfacePrerequisite(), resources: { view: 'prerequisites/index.html', module: 'prerequisites/setup.mjs', files: bundle.hashes } };
    await fs.mkdir(path.join(root, 'runtime/prerequisites'), { recursive: true });
    for (const [file, text] of Object.entries(bundle.files)) await fs.writeFile(path.join(root, 'runtime/prerequisites', file), text);
    await fs.writeFile(path.join(root, 'input.zip'), 'neutral');
    for (const action of ['install', 'cancelled', 'closed', 'hidden', 'navigated', 'security', 'choose-cancelled', 'oversized']) {
      const config = path.join(root, 'config.json');
      await fs.writeFile(config, JSON.stringify({ root, prerequisite: action === 'oversized' ? { ...prerequisite, limits: { ...prerequisite.limits, archiveBytes: 1 } } : prerequisite, action, theme: action === 'cancelled' ? 'dark' : 'light' }));
      const result = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
        const child = spawn(executable!, [config], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, killSignal: 'SIGTERM' });
        let output = '';
        child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
        child.once('error', reject); child.once('exit', code => resolve({ code, output }));
      });
      assert.equal(result.code, 0, `${action}: ${result.output}`);
      assert.match(result.output, /passed/);
    }
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
