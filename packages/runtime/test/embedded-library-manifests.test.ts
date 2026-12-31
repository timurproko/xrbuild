import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { componentMetadataErrors } from '../src/component-settings.ts';

// The library parameter declarations that ship in the embedded libraries must satisfy the contract the panel enforces.
test('embedded library manifests declare valid component parameters', async () => {
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  for (const library of ['ui-kit', 'voice-assistant']) {
    const manifest = JSON.parse(await fs.readFile(path.join(repo, 'embedded/projects/core', library, 'app.json'), 'utf8'));
    assert.deepEqual(componentMetadataErrors(manifest), [], library);
  }
});
