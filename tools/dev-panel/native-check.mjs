#!/usr/bin/env node
// `pnpm native:check`: the test runner's disposable native build and test, with the control panel's CMake discovery.
import { findCmake, visualStudioGenerator } from '@xr-build/control-panel/packaging';
import { nativeCheck } from '@xr-build/test-runner/native';

async function tools() {
  const cmake = findCmake();
  if (!cmake) throw new Error('CMake was not found; install the Visual Studio C++ workload or CMake.');
  return { cmake, generator: process.platform === 'win32' ? visualStudioGenerator(cmake) : null };
}

nativeCheck(process.argv.slice(2), { tools }).then(code => { process.exitCode = code; }, error => { console.error(`[native-check] ${error.message}`); process.exitCode = 2; });
