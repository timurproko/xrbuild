import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
test('published normalized replay entry bundles without Node, fixtures or private panel modules', async () => {
  const result = await build({ entryPoints: [fileURLToPath(import.meta.resolve('@xr-build/plugin-api/recorded-input'))], bundle: true, platform: 'browser', write: false, metafile: true });
  const inputs = Object.keys(result.metafile!.inputs);
  assert.ok(inputs.some(p => p.endsWith('runtime/src/recorded-input.ts')));
  assert.ok(inputs.every(p => !p.includes('control-panel') && !p.includes('/test/')));
  assert.ok(result.outputFiles[0].text.includes('app-keyboard-v1'));
});
