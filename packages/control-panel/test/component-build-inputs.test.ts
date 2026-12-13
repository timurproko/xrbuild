import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { embeddedInputs } from '../src/embedded-inputs.ts';

test('component source and manifest changes invalidate managed app output without changing embedded source ownership', async (t) => {
  const root = await temporaryDirectory(t, { prefix: 'component-inputs' });
  await fs.mkdir(path.join(root, 'embedded'));
  await fs.writeFile(path.join(root, 'embedded/package.json'), '{"private":true}');
  const before = await embeddedInputs(root);
  await fs.mkdir(path.join(root, 'packages/react/src'), { recursive: true });
  await fs.writeFile(path.join(root, 'packages/react/src/index.ts'), 'export const bridge = 1;');
  const source = await embeddedInputs(root);
  assert.notEqual(source.fingerprint, before.fingerprint);
  assert.equal(source.sourceFingerprint, before.sourceFingerprint);
  await fs.writeFile(path.join(root, 'packages/react/package.json'), '{"name":"@fixture/components","version":"1.0.0"}');
  const manifest = await embeddedInputs(root);
  assert.notEqual(manifest.fingerprint, source.fingerprint);
  assert.equal(manifest.sourceFingerprint, before.sourceFingerprint);
  assert.deepEqual(await fs.readdir(path.join(root, 'embedded')), ['package.json']);

  await fs.mkdir(path.join(root, 'packages/ui-kit/src/react'), { recursive: true });
  await fs.writeFile(path.join(root, 'packages/ui-kit/src/react/controls.tsx'), 'export const Button = () => null;');
  const controls = await embeddedInputs(root);
  assert.notEqual(controls.fingerprint, manifest.fingerprint);
  assert.equal(controls.sourceFingerprint, before.sourceFingerprint);
  await fs.writeFile(path.join(root, 'packages/ui-kit/package.json'), '{"exports":{"./react":"./src/react/index.ts"}}');
  const publicEntry = await embeddedInputs(root);
  assert.notEqual(publicEntry.fingerprint, controls.fingerprint);
  assert.equal(publicEntry.sourceFingerprint, before.sourceFingerprint);
  await fs.mkdir(path.join(root, 'embedded/projects/core/ui-kit/src'), { recursive: true });
  await fs.writeFile(path.join(root, 'embedded/projects/core/ui-kit/src/index.ts'), 'export { Button } from "@fixture/controls";');
  const appLibrary = await embeddedInputs(root);
  assert.notEqual(appLibrary.fingerprint, publicEntry.fingerprint);
  assert.notEqual(appLibrary.sourceFingerprint, before.sourceFingerprint);
});
