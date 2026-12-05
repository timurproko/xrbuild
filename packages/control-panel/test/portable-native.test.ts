import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { REPO } from '../src/env.ts';
import { findCmake, visualStudioGenerator } from '../src/host-build.ts';
import { copyContent, digest, hostContent } from '../src/package-content.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { containsProtectedAuthorPath } from '../src/vendor-path-reviews.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';

const exec = promisify(execFile);
const policy = path.join(REPO, 'native/cmake/PortableArtifacts.cmake').replaceAll('\\', '/');
async function scratch() {
  const base = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(base, { recursive: true });
  return fs.mkdtemp(path.join(base, 'portable-native-'));
}

test('portable compiler policy maps nested source/dependency/generated paths and preserves opt-out', { skip: process.platform !== 'win32', timeout: 120000 }, async t => {
  const root = await scratch();
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const core = path.join(root, 'Source with spaces ü'), deps = path.join(core, 'dependencies'), build = path.join(core, 'generated build');
  await fs.mkdir(deps, { recursive: true });
  await fs.writeFile(path.join(core, 'main.cpp'), '#include <cstdio>\nconst char* dependency(); const char* generated();\nint main(){puts(__FILE__);puts(dependency());puts(generated());}\n');
  await fs.writeFile(path.join(deps, 'dep.cpp'), 'const char* dependency(){return __FILE__;}\n');
  await fs.writeFile(path.join(core, 'CMakeLists.txt'), `cmake_minimum_required(VERSION 3.21)
project(portable_probe LANGUAGES CXX)
set(XRB_ROOT "\${CMAKE_CURRENT_SOURCE_DIR}")
set(XRB_THIRD_PARTY "\${CMAKE_CURRENT_SOURCE_DIR}/dependencies")
include("${policy}")
file(WRITE "\${CMAKE_BINARY_DIR}/generated.cpp" "const char* generated(){return __FILE__;}\\n")
add_library(objects STATIC dependencies/dep.cpp "\${CMAKE_BINARY_DIR}/generated.cpp")
add_executable(probe main.cpp)
target_link_libraries(probe PRIVATE objects)
xrb_portable_artifact(objects)
xrb_portable_artifact(probe)
`);
  const cmake = findCmake(); assert.ok(cmake, 'Windows native policy test requires CMake');
  for (const enabled of [false, true]) {
    await exec(cmake, ['-S', core, '-B', build, '-G', visualStudioGenerator(cmake), '-A', 'x64', `-DXRB_PORTABLE_PATHS=${enabled ? 'ON' : 'OFF'}`]);
    await exec(cmake, ['--build', build, '--config', 'Release'], { timeout: 60000 });
    const { stdout } = await exec(path.join(build, 'Release/probe.exe'));
    if (enabled) {
      assert.deepEqual(stdout.trim().replaceAll('\\', '/').split(/\r?\n/), ['runtime-src/main.cpp', 'runtime-deps/dep.cpp', 'runtime-build/generated.cpp']);
      assert.equal((await scanDeliveryFile(path.join(build, 'Release/probe.exe'), 'runtime/probe.exe')).author, false);
    } else assert.match(stdout, /Source with spaces/, 'development opt-out retains its existing source identity');
  }
  await fs.writeFile(path.join(core, 'CMakeLists.txt'), `cmake_minimum_required(VERSION 3.21)\nproject(unsupported NONE)\ninclude("${policy}")\nset(XRB_PORTABLE_PATHS ON)\nxrb_portable_artifact(missing)\n`);
  await assert.rejects(exec(cmake, ['-S', core, '-B', path.join(root, 'unsupported')]), /require MSVC/);
});

// Executed explicitly after a real host build; ordinary Node CI must not pretend
// that an inert executable fixture proves compiler/linker portability.
const runtime = process.env.XRB_TEST_PORTABLE_HOST_RUNTIME ?? (process.env.XRB_TEST_NATIVE_WORKSPACE
  ? (await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE)).releaseDir : undefined);
test('real built host and supervisor pass the unchanged delivery gate; all native members reject author roots', { skip: !runtime, timeout: 180000 }, async t => {
  const root = await scratch();
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const plan = await hostContent(runtime!);
  plan.files.push({ relative: 'mesh-supervisor.exe', hash: await digest(path.join(runtime!, 'mesh-supervisor.exe')) });
  const staged = path.join(root, 'runtime');
  await copyContent(plan, staged);
  const declared = Object.fromEntries(plan.files.map(file => [`runtime/${file.relative}`, file.hash]));
  await verifyDelivery(root, declared); // No authored-binary path review or scanner waiver.
  const roots = [REPO, os.homedir(), runtime!, ...(process.env.XRB_TEST_NATIVE_WORKSPACE ? [process.env.XRB_TEST_NATIVE_WORKSPACE] : []),
    ...JSON.parse(process.env.XRB_TEST_PORTABLE_ROOTS ?? '[]') as string[]];
  for (const file of plan.files.filter(file => /\.(exe|dll)$/i.test(file.relative))) {
    const native = path.join(staged, file.relative);
    const result = await scanDeliveryFile(native, `runtime/${file.relative}`);
    // Full real roots, not vendor-review trailing-name fingerprints: the core's
    // basename is also its (still intentionally retained) development branding.
    const handle = await fs.open(native, 'r');
    let tail = Buffer.alloc(0);
    try {
      for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
        const bytes = Buffer.concat([tail, chunk]);
        for (const text of [bytes.toString('utf8'), bytes.toString('latin1'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')])
          assert.equal(containsProtectedAuthorPath(text, roots), false, `${file.relative}: actual protected author/build root`);
        tail = Buffer.from(bytes.subarray(-16384));
      }
    } finally { await handle.close(); }
    if (/^(app-host|mesh-supervisor)\.exe$/.test(file.relative)) assert.equal(result.author, false, `${file.relative}: absolute native path`);
    t.diagnostic(`${file.relative}: ${file.hash}`);
  }
  // The host's pre-existing branding exception is not a path exception.
  await fs.appendFile(path.join(staged, 'app-host.exe'), '\0C:\\Users\\fixture-author\\checkout\\source.cpp\0');
  declared['runtime/app-host.exe'] = await digest(path.join(staged, 'app-host.exe'));
  await assert.rejects(verifyDelivery(root, declared), /app-host.exe: absolute author path/);
});
