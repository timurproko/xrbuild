import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { coreNativeDependencyRoot, pluginSdkRoot, pluginCmakeVariables, coreVersion, runtimeEntry, panelBrowserFile, hostRuntimeDirectory } from '../index.ts';
import { nativeDependencyRoot, resolvedPluginCmakeVars, nativeDependencyPaths, installNativeDependencies } from '@xr-build/control-panel/packaging';
import { hostPaths } from '@xr-build/control-panel/testing';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('path questions follow their owners for a checkout and prepared dependency cache', async t => {
  const root = await temporaryDirectory(t, { prefix: 'plugin-api-paths' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (name: string, value: string | object) => { const f = path.join(core, name); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, typeof value === 'string' ? value : JSON.stringify(value)); };
  const header = 'synthetic header';
  await write('tools/fetch-deps/deps.lock.json', { 'archive:cef': 'a'.repeat(64), 'archive:ffmpeg': 'b'.repeat(64), 'nlohmann/nlohmann/json.hpp': createHash('sha256').update(header).digest('hex') });
  await write('tools/fetch-deps/sources.mjs', '// pinned sources');
  await write('packages/control-panel/package.json', { version: '0.1.0' });
  assert.equal(await coreVersion(core), '0.1.0');
  assert.equal(pluginSdkRoot(core), path.join(core, 'native/plugin-sdk'));
  assert.equal(hostRuntimeDirectory(core), hostPaths(core).releaseDir);
  assert.equal(await coreNativeDependencyRoot(core, workspace), await nativeDependencyRoot(core, workspace));
  await installNativeDependencies(core, workspace, { line() {}, async run(_exe, args) {
    const generation = args[1].slice('--output='.length);
    for (const f of ['cmake/FindCEF.cmake', 'include/cef_version.h', 'Release/libcef.dll', 'Release/libcef.lib']) await write(path.relative(core, path.join(generation, 'cef', f)), 'synthetic CEF');
    await write(path.relative(core, path.join(generation, 'cef/.fetched-sha256')), 'a'.repeat(64));
    for (const f of ['include/libavcodec/avcodec.h', 'bin/avcodec-63.dll', 'bin/avformat-63.dll', 'bin/avutil-61.dll']) await write(path.relative(core, path.join(generation, 'ffmpeg', f)), 'synthetic FFmpeg');
    await write(path.relative(core, path.join(generation, 'ffmpeg/.fetched-sha256')), 'b'.repeat(64));
    await write(path.relative(core, path.join(generation, 'nlohmann/nlohmann/json.hpp')), header);
  } });
  const dependencies = await coreNativeDependencyRoot(core, workspace);
  assert.equal(dependencies, await nativeDependencyRoot(core, workspace));
  assert.ok(dependencies.startsWith(nativeDependencyPaths(core, workspace).root));
  const bin = path.join(workspace, 'bin'), plugin = { workspaceRoot: workspace, dependencyRoot: path.join(workspace, 'third_party') };
  assert.deepEqual(pluginCmakeVariables({ core, workspace, dependencyRoot: plugin.dependencyRoot, bin, coreDependencies: dependencies }),
    resolvedPluginCmakeVars(core, { plugin, outputDir: bin } as any, dependencies));
  assert.equal(runtimeEntry(), fileURLToPath(import.meta.resolve('@app/runtime')));
  await fs.access(panelBrowserFile('dom-controls.js'));
});
