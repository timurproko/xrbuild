import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { COMPONENT_RECIPE, COMPONENT_RECIPE_FILES } from '../src/embedded-inputs.ts';
import { REPO } from '../src/env.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent: docs/development.md requires a recipe decision when an audited build source changes.

/**
 * Per-package fingerprints carry COMPONENT_RECIPE instead of the panel's own build source files. When one of those
 * files changes, this test fails until its author decides:
 * - built output (application components, an app's web build or working copy) could differ: raise COMPONENT_RECIPE in
 *   embedded-inputs.ts, which makes every receipt stale once, and record the new number and hash here;
 * - it cannot: record the new hash here, with a note why, as the entries below do.
 *
 * Recipe 1 (rebuild-changed-part): the files as they are when per-package fingerprints were introduced.
 * Recipe 1, new hash (component-install-narrow): a component rebuild installs only the plugin packages' dependencies from
 * a complete store and computes its plan and input checks once. The plugin folders and built output are the same
 * (rebuild-equivalence.test.ts); only app dependencies, which nothing reads from the service runtime, are left out.
 * Recipe 1, new hash (component-install-narrow review): the narrowed install also installs the workspace root's own
 * dependencies (--include-workspace-root); the embedded root declares none today, so no output changes.
 * Recipe 1, new hash (headset-input-default): embedded-source-refresh.ts lists `headset` among the personal app.json
 *   fields, so a local Hands/Controllers choice is kept when a bundled app's source is refreshed. That only decides how
 *   app.json merges; it builds nothing, so built output cannot differ.
 * Recipe 1, new hash (panel-polish-and-station-fixes): plugin-manager.ts reads an optional enabledByDefault manifest flag
 * and an optional enabled preference list. Which plugins are on is a runtime preference, as before; build commands,
 * installed dependencies and built output are unchanged.
 * Recipe 1, new hash (native-deps-cache): embedded-inputs.ts also refuses a build workspace under the core's `.cache/`,
 *   where fetched native dependencies now live. That only rejects a workspace location; build commands, installed
 *   dependencies and built output are unchanged.
 * Recipe 1, new hash (controller-mapping-editor): embedded-source-refresh.ts lists `controllerMapping` among the
 *   personal app.json fields, so a local controller schema choice is kept when a bundled app's source is refreshed. Like
 *   `headset`, that only decides how app.json merges; it builds nothing, so built output cannot differ.
 * Recipe 1, new hash (cumulative-panel-fixes): plugin-manager.ts validates a setting's `inUse` label, stores only
 *   settings that differ from their defaults and reads run status lines. Effective settings are unchanged (defaults
 *   still apply), so built output cannot differ.
 * Recipe 1, new hash (dev-sandbox-cleanup): producers announce a committed receipt to automatic output retention after
 *   their lock is released, and output readers (project/effective output, service runtime) take reader leases. Neither
 *   changes what is copied, installed or built, so built output cannot differ.
 * Recipe 1, new hash (dev-sandbox-cleanup fix round): project-build.ts, service-artifacts.ts and
 *   embedded-project-state.ts let readers pass a retention maintenance lock and make lock takers wait for it. Only lock
 *   admission changes; what is copied, installed or built is unchanged, so built output cannot differ.
 */
// Combined settings-default fixes, plugin API environment and published imports preserve generated app output.
// service-artifacts.ts: a recorded runtime that was deleted is reported as needing a build; built output is unchanged.
// embedded-inputs.ts (app-development-fixes item 11): source copies skip Rebuild's core-copy backup folders. A bundled app
// never holds such a backup and every other input is copied as before, so built output cannot differ.
// plugin-manager.ts retries only the final preference-file rename on Windows. The saved bytes, build inputs and commands
// are unchanged, so existing build receipts remain valid.
// Warm handoff checks cancellation before committing preferences and component receipts and keeps the
// last service runtime on cancellation. Successful builds use the same inputs, commands and output.
// plugin-manager.ts (fold-advanced-runtime-settings) also accepts an `advanced` flag on a runtime setting, which only
// decides where the Settings card draws it. Setting values, build inputs and commands are unchanged.
// plugin-manager.ts (advanced-settings-list) also sets that flag from a manifest's top-level advancedSettings list, with
// the same effect. Setting values, build inputs and commands are unchanged.
// plugin-manager.ts (shared rules) imports the shortcut check from ui/shared/models. Only the import path changes, so built output cannot differ and the recipe stays 1.
// plugin-manager.ts (agents plugin) reads an optional glyphDetail flag from a plugin manifest for the plugin icon's tint. It only adds a manifest field a plugin may set; no component build reads it, so built output cannot differ and the recipe stays 1.
// Bounded reads preserve source and installed receipt bytes; check-only HTML finalization emits nothing.
// embedded-inputs.ts (screenshots) skips a workspace `screenshots` folder when hashing inputs, as it does `recordings`, so captures never change a fingerprint. No component keeps sources there, so built output cannot differ and the recipe stays 1.
// service-artifacts.ts and embedded-inputs.ts (shared readiness answers) keep one readiness answer and hash the inputs again only when a size and modification-time walk moves. What is copied, installed or built is unchanged, so built output cannot differ and the recipe stays 1.
// plugin-manager.ts (conditional runtime settings) checks a visibility rule; effective build settings are unchanged.
// The additive runtime declarations affect delivery payloads, not the embedded component, app, or working-copy builds.
// Discovery can reuse a validated fingerprint, without changing the source digest, build steps or generated output.
const RECORDED = { recipe: 1, files: 'f84883a342bc25f299b6ae24acf337c755a373c1c2ac3d0aa67b1af39e2653ca' };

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
  const copy = await temporaryDirectory(t, { prefix: 'recipe' });
  for (const relative of COMPONENT_RECIPE_FILES) {
    await fs.mkdir(path.dirname(path.join(copy, relative)), { recursive: true });
    await fs.writeFile(path.join(copy, relative), (await fs.readFile(path.join(REPO, relative), 'utf8')).replace(/\r?\n/g, '\r\n'));
  }
  assert.equal(await recipeFilesHash(copy), await recipeFilesHash(REPO));
  await fs.appendFile(path.join(copy, COMPONENT_RECIPE_FILES.at(-1)!), '// changed\n');
  assert.notEqual(await recipeFilesHash(copy), await recipeFilesHash(REPO));
});
