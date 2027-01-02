import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';

test('only the privately selected HDR panorama is included in a VR package', async t => {
  const root = await temporaryDirectory(t, { prefix: 'environment-package' });
  const source = path.join(root, 'source'); await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
  const stage = async (name: string, testEnvironment?: 'studio' | 'coast', mode: 'vr' | 'mr' = 'vr') => {
    const folder = path.join(root, name, 'inputs');
    const options = { app: source, runtimeDir: '', plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, handPolicy: 'webxr' as const,
      headsetInputs: { hands: false, controllers: false, handRay: false, controllerModels: 'off' as const, mode, environment: { color: '#112233' }, ...(testEnvironment ? { testEnvironment } : {}) },
      projectName: 'Example', identity: {}, out: path.join(root, name, 'out'), workDir: path.join(root, name, 'work'), log() {} };
    return stageResolvedInputs(await resolvePackagerInputs(options, false, folder), folder);
  };
  for (const [name, preset, mode] of [['color', undefined, 'vr'], ['studio', 'studio', 'vr'], ['coast', 'coast', 'vr'], ['mr', 'studio', 'mr']] as const) {
    const staged = await stage(name, preset, mode);
    const entries = Object.keys(staged.stagedTree!.files).filter(file => file.startsWith('app/xr-environments/'));
    const hdr = entries.filter(file => file.endsWith('.hdr'));
    assert.deepEqual(hdr, mode === 'vr' && preset ? [`app/xr-environments/${preset}.hdr`] : []);
    if (hdr.length) {
      assert.ok(entries.includes('app/xr-environments/LICENSE.txt'));
      assert.ok(entries.includes('app/xr-environments/VENDORED-NOTICE.txt'));
    } else assert.deepEqual(entries, []);
  }
});
