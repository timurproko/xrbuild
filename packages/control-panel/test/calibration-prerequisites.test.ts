// Core discovery is independent of the provider's bridge/capture implementation tests.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { CalibrationTools } from '../src/calibration-tools.ts';

test('core discovery distinguishes absent, disabled, conflicting and incompatible calibration contributions', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'cal-discovery-'));
  const core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace);
  const tools = new CalibrationTools(core, workspace, () => { assert.fail('passive discovery must not acquire'); });
  t.after(async () => { await tools.close(); await fs.rm(root, { recursive: true, force: true }); });
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  assert.equal((await tools.status()).code, 'plugin-unavailable');
  const plugin = async (name: string) => {
    const dir = path.join(workspace, 'plugins', name);
    await write(path.join(dir, 'xrb-plugin.json'), { title: name, type: 'input', version: '1.0.0', exports: { 'camera-calibration': './calibration.mjs' } });
    await write(path.join(dir, 'calibration.mjs'), 'export const incompatible=true;');
  };
  await plugin('camera-one');
  await write(path.join(workspace, 'xrb-plugins.json'), { disabled: ['camera-one'], settings: {} });
  assert.equal((await tools.status()).code, 'plugin-unavailable');
  await write(path.join(workspace, 'xrb-plugins.json'), { disabled: [], settings: {} });
  assert.match((await tools.status()).reason!, /no compatible mount/);
  await plugin('camera-two');
  const conflict = await tools.status(); assert.match(conflict.reason!, /owners conflict/); assert.equal(conflict.recovery, 'plugins');
});
