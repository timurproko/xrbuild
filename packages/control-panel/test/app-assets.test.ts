import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { appAssetFiles, copyMissingAppAssets } from '../src/app-assets.ts';
import { duplicateSkip } from '../src/embedded-projects.ts';

test('a build without appAssets() still ships the app\'s assets/: the panel copies only what is missing', async (t) => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'app-assets' }));
  const app = path.join(root, 'app'), dist = path.join(app, 'dist');
  for (const [file, text] of [['assets/models/hand.glb', 'new'], ['assets/sounds/pop.mp3', 'pop'], ['assets/README.md', 'notes'], ['assets/.keep', ''], ['dist/assets/models/hand.glb', 'built'], ['dist/index.html', '<html></html>']]) {
    await fs.mkdir(path.dirname(path.join(app, file)), { recursive: true });
    await fs.writeFile(path.join(app, file), text);
  }
  assert.deepEqual(await appAssetFiles(app), ['models/hand.glb', 'sounds/pop.mp3']);
  const allowed: string[] = [];
  assert.deepEqual(await copyMissingAppAssets(app, dist, (file) => allowed.push(file)), ['sounds/pop.mp3']);
  assert.equal(await fs.readFile(path.join(dist, 'assets', 'sounds', 'pop.mp3'), 'utf8'), 'pop');
  assert.equal(await fs.readFile(path.join(dist, 'assets', 'models', 'hand.glb'), 'utf8'), 'built', 'what the build emitted stays');
  assert.deepEqual(allowed, [path.join(dist, 'assets', 'sounds', 'pop.mp3')], 'every write passes the writable-path check');
  await assert.rejects(fs.access(path.join(dist, 'assets', 'README.md')), 'notes stay out');
  assert.deepEqual(await copyMissingAppAssets(path.join(root, 'none'), dist), [], 'an app without assets/ copies nothing');
});

test('Duplicate keeps assets/, the build step ships it and the template and the showcase build with appAssets()', () => {
  const skip = duplicateSkip({ kind: 'app', scripts: { build: 'build' } } as never);
  assert.equal(skip('', 'assets'), false); assert.equal(skip('assets', 'models'), false); assert.equal(skip('assets/models', 'hand.glb'), false);
  const build = readFileSync(new URL('../src/features/rebuild/browser-build.ts', import.meta.url), 'utf8');
  assert.match(build, /await this\.shipAppAssets\(p, m, ctx\);\r?\n\s*if \(await this\.finalizeBrowserOutput/);
  for (const config of ['../../../templates/app/vite.config.js', '../../../embedded/projects/core/ui-kit/vite.config.js']) {
    const text = readFileSync(new URL(config, import.meta.url), 'utf8');
    assert.match(text, /import \{ appAssets \} from '@app\/runtime\/vite';/, config);
    assert.match(text, /appAssets\(\)\]/, config);
  }
});
