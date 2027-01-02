import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { nativeDependencyRoot, nativeDependencyStatus, installNativeDependencies } from '../src/native-dependencies.ts';
import { rebuildForUpdate } from '../src/update-rebuild.ts';
import { rebuildUpdatedSources } from '../src/update-runtime.ts';
import { finishUpdateWork, SharedNativeFailure, type BuildScope, type FollowupDeps } from '../src/update-followup.ts';
import type { RepoOutcome } from '../src/update.ts';
import type { JobContext } from '../src/jobs.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

const header = 'synthetic pinned native header', headerHash = createHash('sha256').update(header).digest('hex');
const tools = async () => ({ cmake: 'synthetic-cmake', generator: 'synthetic-generator' }) as Awaited<ReturnType<typeof import('../src/desktop-setup.ts').probeDesktopTools>>;

// A pre-FFmpeg install: a published CEF/JSON generation, then a pull that adds the FFmpeg pin to the lock and sources.
async function staleInstall(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'update-native-libraries' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, value: string | object) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  const events: string[] = []; let failFetch = false, fetches = 0, configured = '';
  await write(path.join(core, 'tools/fetch-deps/deps.lock.json'), { 'archive:cef': 'a'.repeat(64), 'archive:ffmpeg': 'b'.repeat(64), 'nlohmann/nlohmann/json.hpp': headerHash });
  await write(path.join(core, 'tools/fetch-deps/sources.mjs'), '// sources');
  await write(path.join(core, 'native/host/CMakeLists.txt'), '# synthetic host');
  const ctx: JobContext = { line() {}, async run(_command, args) {
    if (args[0] === path.join(core, 'tools/fetch-deps/fetch-deps.mjs')) {
      events.push('fetch'); fetches++; if (failFetch) throw new Error('download failed');
      const out = args[1]!.slice('--output='.length);
      for (const file of ['cmake/FindCEF.cmake', 'include/cef_version.h', 'Release/libcef.dll', 'Release/libcef.lib']) await write(path.join(out, 'cef', file), 'cef');
      await write(path.join(out, 'cef/.fetched-sha256'), 'a'.repeat(64)); await write(path.join(out, 'nlohmann/nlohmann/json.hpp'), header);
      {
        for (const file of ['include/libavcodec/avcodec.h', 'bin/avcodec-63.dll', 'bin/avformat-63.dll', 'bin/avutil-61.dll']) await write(path.join(out, 'ffmpeg', file), 'ffmpeg');
        await write(path.join(out, 'ffmpeg/.fetched-sha256'), 'b'.repeat(64));
      }
    } else if (args[0] === '-S') {
      events.push('configure'); configured = args.find(arg => arg.startsWith('-DXRB_THIRD_PARTY='))!; const build = args[args.indexOf('-B') + 1]!;
      await write(path.join(build, 'CMakeCache.txt'), `CMAKE_HOME_DIRECTORY:INTERNAL=${args[1]}\n`);
    } else if (args[0] === '--build') await write(path.join(args[1]!, 'Release/app-host.exe'), 'synthetic host');
  } };
  // The installed generation predates the pull; the pull changes the pinned inputs, so its receipt is stale.
  await installNativeDependencies(core, workspace, ctx); events.length = 0; fetches = 0;
  const pull = async () => { await write(path.join(core, 'tools/fetch-deps/sources.mjs'), '// sources with a newer FFmpeg'); };
  return { core, workspace, ctx, events, pull, fetches: () => fetches, configured: () => configured, failFetch: (value: boolean) => { failFetch = value; }, reset: () => { events.length = 0; fetches = 0; } };
}

test('a fresh post-pull worker installs stale native libraries before its first build, then leaves the valid generation alone', async t => {
  const f = await staleInstall(t);
  await f.pull();
  const stale = await nativeDependencyStatus(f.core, f.workspace);
  assert.equal(stale.ready, false); assert.equal(stale.blocked, false);
  await assert.rejects(nativeDependencyRoot(f.core, f.workspace), /Native dependency inputs changed/, 'the old worker failure this replaces');
  await rebuildForUpdate(f.core, f.workspace, f.ctx, 'core', tools);
  assert.deepEqual(f.events.slice(0, 2), ['fetch', 'configure'], 'libraries are refreshed before CMake reads them');
  const status = await nativeDependencyStatus(f.core, f.workspace);
  assert.equal(status.ready, true); assert.ok(f.configured().includes(status.root.split(path.sep).join('/')), 'the build uses the new generation');
  await rebuildForUpdate(f.core, f.workspace, f.ctx, 'core', tools); assert.equal(f.fetches(), 1, 'a valid generation is not fetched again');
});

test('readiness checks the FFmpeg payload, including the developer fallback', async t => {
  const f = await staleInstall(t), generation = (await nativeDependencyStatus(f.core, f.workspace)).root;
  const fallback = path.join(f.core, '.cache/native-deps');
  await fs.cp(generation, fallback, { recursive: true });
  await fs.rm(f.workspace, { recursive: true, force: true });
  assert.equal((await nativeDependencyStatus(f.core, f.workspace)).ready, true, 'a complete developer root is ready');
  await fs.rm(path.join(fallback, 'ffmpeg/bin/avformat-63.dll'));
  const incomplete = await nativeDependencyStatus(f.core, f.workspace);
  assert.equal(incomplete.ready, false); assert.match(incomplete.problem!, /FFmpeg/);
  await fs.rm(path.join(fallback, 'ffmpeg'), { recursive: true });
  assert.equal((await nativeDependencyStatus(f.core, f.workspace)).ready, false, 'a CEF/JSON-only root is not ready');
});

test('a shared library failure is named once, defers the workspace build, keeps the markers, and the retry repairs the PC', async t => {
  const f = await staleInstall(t); await f.pull(); f.failFetch(true);
  const markers = await Promise.all(['core', 'workspace'].map(async role => { const file = path.join(path.dirname(f.workspace), `${role}.marker`); await fs.writeFile(file, 'x'); return file; }));
  const repo = (role: 'core' | 'workspace', marker: string) => ({ role, roles: [role], dir: role, state: 'up-to-date', pending: true, marker }) as unknown as RepoOutcome;
  const repositories = [repo('core', markers[0]!), repo('workspace', markers[1]!)], builds: string[] = [];
  const base = { prepareCore: async () => 'unchanged', prepareComponents: async () => {}, outputsReady: async () => false };
  const build = async (scope: BuildScope) => { builds.push(scope); await rebuildForUpdate(f.core, f.workspace, f.ctx, scope, tools); return ['app-host']; };
  const failed = await finishUpdateWork(repositories, f.ctx, { ...base, activateWorkspace: async () => {}, build } as unknown as FollowupDeps);
  assert.equal(failed.steps.find(step => step.id === 'core-build')!.state, 'failed');
  assert.match(failed.steps.find(step => step.id === 'core-build')!.reason!, /Native libraries: download failed/);
  assert.equal(failed.steps.find(step => step.id === 'workspace-build')!.state, 'deferred');
  assert.deepEqual(builds, ['core'], 'the workspace build does not repeat the shared failure');
  assert.ok(repositories.every(item => item.pending)); await Promise.all(markers.map(file => fs.access(file)));
  // The next Update on the same PC: the download works, the host builds, and no marker is left.
  f.failFetch(false); builds.length = 0;
  const repaired = await finishUpdateWork(repositories, f.ctx, { ...base, build } as unknown as FollowupDeps);
  assert.ok(repaired.steps.every(step => step.state !== 'failed' && step.state !== 'deferred'));
  assert.ok(repositories.every(item => !item.pending)); for (const file of markers) await assert.rejects(fs.access(file));
  assert.equal((await nativeDependencyStatus(f.core, f.workspace)).ready, true);
});

test('the parent names a shared library failure, and any other build failure is still an ordinary exit error', async () => {
  const ctx = { line() {} } as unknown as JobContext, core = path.resolve('c'), workspace = path.resolve('w');
  await assert.rejects(rebuildUpdatedSources(core, workspace, ctx, async (_c, _a, line) => { line('XRB_UPDATE_SHARED_FAILURE "Native libraries: hash mismatch"'); return 1; }), error => error instanceof SharedNativeFailure && /hash mismatch/.test(error.message));
  await assert.rejects(rebuildUpdatedSources(core, workspace, ctx, async () => 1), error => !(error instanceof SharedNativeFailure) && /exited with 1/.test((error as Error).message));
});

test('a genuine compiler failure is still reported and does not defer the workspace build', async () => {
  const repo = (role: 'core' | 'workspace') => ({ role, roles: [role], dir: role, state: 'up-to-date', pending: true, marker: null }) as unknown as RepoOutcome;
  const builds: string[] = [], ctx = { line() {} } as unknown as JobContext;
  const result = await finishUpdateWork([repo('core'), repo('workspace')], ctx, { prepareCore: async () => 'unchanged', prepareComponents: async () => {}, activateWorkspace: async () => {}, outputsReady: async () => false,
    build: async scope => { builds.push(scope); throw new Error('C2065 compiler error'); } } as unknown as FollowupDeps);
  assert.deepEqual(builds, ['core', 'workspace']);
  assert.match(result.steps.find(step => step.id === 'core-build')!.reason!, /compiler error/);
});
