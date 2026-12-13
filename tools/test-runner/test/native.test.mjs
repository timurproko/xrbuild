import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { nativeCheck, parseNativeArgs } from '../native.mjs';
import { temporaryDirectory } from '../temp.mjs';

// No compiler runs here: tool invocations are intercepted and recorded.
const tools = async () => ({ cmake: 'cmake', generator: 'Visual Studio 18 2026' });
test('native helper forwards short build path without moving product runtime', async t => {
  const base = await temporaryDirectory(t, { prefix: 'nat' }), env = { XRB_TEST_ROOT: base, PATH: process.env.PATH }, calls = [];
  const run = async (command, args, options) => { calls.push({ command, args, env: options.env }); if (command === 'cmake' && args[0] === '-S') await fs.mkdir(args[3], { recursive: true }); return 0; };
  const args = ['--source=native/host', '--target=recorded-lane-tests', '--test=recorded-lane-tests.exe', '--third-party=.cache/native-deps', '--define=XRB_PORTABLE_PATHS=ON', '--env=XRB_TEST_RECORDED_INPUT_HOST', '--env=XRB_DELIVERED_INPUT_FIXTURE=delivered-input-tests.exe', '--clean-first', '--path-tail=0', '--', 'packages/control-panel/test/recorded-input-cef.fixture.ts'];
  assert.equal(await nativeCheck(args, { env, run, tools, log: () => {} }), 0);
  const [configure, build, exe, fixture] = calls;
  const buildDir = configure.args[3], run_ = path.dirname(buildDir);
  assert.equal(path.dirname(run_), base); assert.equal(path.basename(buildDir), 'b', 'default build folder is <run>/b');
  assert.deepEqual(configure.args.slice(4, 8), ['-G', 'Visual Studio 18 2026', '-A', 'x64']);
  assert.ok(configure.args.some(arg => arg.endsWith('/.cache/native-deps') && arg.startsWith('-DXRB_THIRD_PARTY=')));
  assert.ok(configure.args.includes('-DXRB_PORTABLE_PATHS=ON'));
  assert.deepEqual(build.args, ['--build', buildDir, '--config', 'Release', '--clean-first', '--parallel', '--target', 'recorded-lane-tests']);
  assert.equal(exe.command, path.join(buildDir, 'Release', 'recorded-lane-tests.exe'));
  assert.equal(exe.env.TEMP, run_, 'native OS temp APIs use the run');
  assert.deepEqual(fixture.args, ['--test', 'packages/control-panel/test/recorded-input-cef.fixture.ts']);
  assert.equal(fixture.env.XRB_TEST_RECORDED_INPUT_HOST, path.join(buildDir, 'Release'));
  assert.equal(fixture.env.XRB_DELIVERED_INPUT_FIXTURE, path.join(buildDir, 'Release', 'delivered-input-tests.exe'));
  await assert.rejects(fs.access(run_), 'the run and its build folder are removed');
  // A failing step stops the sequence, keeps its status and still removes the run.
  calls.length = 0;
  assert.equal(await nativeCheck(['--source=native/host', '--test=a.exe', '--path-tail=0'], { env, run: async (c, a) => { calls.push(a); return a[0] === '--build' ? 5 : 0; }, tools, log: () => {} }), 5);
  assert.equal(calls.length, 2);
  // An explicit caller build folder is never deleted.
  const owned = path.join(base, 'caller-build'); await fs.mkdir(owned); await fs.writeFile(path.join(owned, 'CMakeCache.txt'), 'x');
  assert.equal(await nativeCheck(['--source=native/host', `--build-dir=${owned}`, '--path-tail=0'], { env, run: async () => 0, tools, log: () => {} }), 0);
  assert.equal(await fs.readFile(path.join(owned, 'CMakeCache.txt'), 'utf8'), 'x');
  for (const bad of [['--test=../x.exe'], ['--env=1BAD'], ['--define=-x'], ['--config=Re lease'], ['--source=a', '--source=b'], ['--bogus=1']]) assert.throws(() => parseNativeArgs(bad));
});

test('native check takes CMake discovery from its caller', async t => {
  const manifest = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.dependencies, undefined, 'the test runner depends on no workspace package it tests');
  const env = { XRB_TEST_ROOT: await temporaryDirectory(t, { prefix: 'native' }) };
  await assert.rejects(nativeCheck(['--source=native/host', '--path-tail=0'], { env, run: async () => 0, log: () => {} }), /pnpm native:check/);
});
