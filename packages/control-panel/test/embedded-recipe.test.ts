import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { COMPONENT_RECIPE, COMPONENT_RECIPE_FILES } from '../src/embedded-inputs.ts';
import { REPO } from '../src/env.ts';

/**
 * Per-package fingerprints carry COMPONENT_RECIPE instead of the panel's own build source files. When one of those
 * files changes, this test fails until its author decides:
 * - built output (application components, an app's web build or working copy) could differ: raise COMPONENT_RECIPE in
 *   embedded-inputs.ts, which makes every receipt stale once, and record the new number and hash here;
 * - it cannot: record the new hash here, with a note why, as the entries below do.
 *
 * Recipe 1 (rebuild-changed-part): the files as they are when per-package fingerprints were introduced.
 */
const RECORDED = { recipe: 1, files: '583ae2097030ca68752565b3b06f3b531fb57dbf998196966b9ecb6631912c52' };

async function recipeFilesHash(repo: string): Promise<string> {
  const hash = createHash('sha256').update('component-recipe-files\0');
  for (const relative of COMPONENT_RECIPE_FILES) hash.update(relative).update('\0').update((await fs.readFile(path.join(repo, relative), 'utf8')).replace(/\r\n/g, '\n')).update('\0');
  return hash.digest('hex');
}

test('the build recipe version and the hash of the panel build source files were decided together', async () => {
  const current = await recipeFilesHash(REPO);
  assert.equal(COMPONENT_RECIPE, RECORDED.recipe, 'COMPONENT_RECIPE changed: record the new number and the files hash in this test');
  assert.equal(current, RECORDED.files, `A panel build source file changed (${COMPONENT_RECIPE_FILES.join(', ')}). Raise COMPONENT_RECIPE if built output could differ; then record files: '${current}' here with a note.`);
});

test('the recipe hash ignores checkout line endings and changes with any recipe file', async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const copy = await fs.mkdtemp(path.join(scratch, 'recipe-'));
  t.after(() => fs.rm(copy, { recursive: true, force: true }));
  for (const relative of COMPONENT_RECIPE_FILES) {
    await fs.mkdir(path.dirname(path.join(copy, relative)), { recursive: true });
    await fs.writeFile(path.join(copy, relative), (await fs.readFile(path.join(REPO, relative), 'utf8')).replace(/\r?\n/g, '\r\n'));
  }
  assert.equal(await recipeFilesHash(copy), await recipeFilesHash(REPO));
  await fs.appendFile(path.join(copy, COMPONENT_RECIPE_FILES.at(-1)!), '// changed\n');
  assert.notEqual(await recipeFilesHash(copy), await recipeFilesHash(REPO));
});
