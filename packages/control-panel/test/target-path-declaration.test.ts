import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { effectiveSettings, pluginMeta, validateSettings } from '../src/plugin-manager.ts';

test('target-machine annotation is checked runtime text metadata, not another settings editor', async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? os.tmpdir();
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'target-declaration-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const dir = path.join(workspace, 'plugins', 'tracker');
  await fs.mkdir(dir, { recursive: true });
  const field = { key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '' };
  const write = (fields: object) => fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '1.0.0', ...fields }));
  for (const flag of [undefined, false, true]) {
    await write({ settings: [{ ...field, ...(flag === undefined ? {} : { targetMachinePath: flag }) }] });
    const meta = await pluginMeta(workspace, 'tracker');
    assert.equal(meta.settings![0].targetMachinePath, flag);
    assert.equal(meta.settings![0].type, 'text');
    assert.deepEqual(effectiveSettings(meta.settings!, {}), { calibrationPath: '' });
    assert.deepEqual(validateSettings(meta.settings!, { calibrationPath: 'C:/Rig data/calibration.json' }), { calibrationPath: 'C:/Rig data/calibration.json' });
    assert.deepEqual(meta.panelSettings, []);
    assert.equal(meta.config, undefined);
  }
  for (const invalid of ['true', 1, null, {}, []]) {
    await write({ settings: [{ ...field, targetMachinePath: invalid }] });
    await assert.rejects(pluginMeta(workspace, 'tracker'), /invalid targetMachinePath/);
  }
  for (const type of ['boolean', 'number', 'select', 'shortcut']) {
    await write({ settings: [{ ...field, type, targetMachinePath: true }] });
    await assert.rejects(pluginMeta(workspace, 'tracker'), /invalid targetMachinePath/);
  }
  for (const fields of [{ config: [{ ...field, targetMachinePath: true }] }, { panel: { settings: [{ ...field, targetMachinePath: true }] } }]) {
    await write(fields);
    await assert.rejects(pluginMeta(workspace, 'tracker'), /invalid targetMachinePath/);
  }
});
