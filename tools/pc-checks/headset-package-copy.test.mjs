import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { prepareHeadsetPackageReadme } from './pc-checks.mjs';

test('captain request: the disposable headset check has a neutral README without changing UI Kit', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-copy' });
  const folder = 'pc-headset-package-copy', copy = path.join(root, 'projects', 'core', folder);
  const source = fileURLToPath(new URL('../../embedded/projects/core/ui-kit/README.md', import.meta.url));
  const original = await fs.readFile(source, 'utf8');
  await fs.mkdir(copy, { recursive: true });
  await fs.copyFile(source, path.join(copy, 'README.md'));
  prepareHeadsetPackageReadme(root, { dir: `projects/core/${folder}` }, folder);
  assert.equal(await fs.readFile(path.join(copy, 'README.md'), 'utf8'), '# Embedded Check\n');
  assert.equal(await fs.readFile(source, 'utf8'), original);
});
