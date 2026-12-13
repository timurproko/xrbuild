import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { REVIEWED, checkTempUsage, findTempUses } from '../check-temp-usage.mjs';
import { temporaryDirectory } from '../temp.mjs';

const apis = (text, file) => findTempUses(text, file).map(use => use.api);

test('temp usage guard sees aliases, requires and dynamic imports but not fixture strings', () => {
  const planted = {
    'named.test.ts': "import { mkdtemp } from 'node:fs/promises';\nawait mkdtemp('x');",
    'renamed.test.ts': "import { mkdtemp as make, mkdtempSync as makeSync } from 'fs';\nmake('a', () => {}); makeSync('b');",
    'default.test.ts': "import fs from 'node:fs/promises';\nimport os from 'node:os';\nawait fs.mkdtemp(os.tmpdir());",
    'namespace.test.mts': "import * as system from 'os';\nconst t = system.tmpdir;\nt();",
    'promises.test.mjs': "import { promises as p } from 'node:fs';\nimport { promises } from 'fs';\nawait p.mkdtemp('a'); await promises.mkdtemp('b');",
    'destructured.test.ts': "import fs from 'node:fs';\nconst { mkdtempSync: m } = fs;\nconst { promises: { mkdtemp } } = fs;\nm('a'); await mkdtemp('b');",
    'require.test.cjs': "const os = require('node:os');\nconst { mkdtempSync } = require('fs');\nos.tmpdir(); mkdtempSync('x'); require('os').tmpdir();",
    'dynamic.test.mjs': "const { tmpdir } = await import('node:os');\nconst fs = (await import('node:fs/promises')).default;\ntmpdir(); await fs.mkdtemp('x');",
    'element.test.ts': "import os from 'node:os';\nos['tmpdir']();",
    'reassigned.test.ts': "import os from 'node:os';\nconst system = os;\nconst where = os.tmpdir;\nsystem.tmpdir(); where();",
    'value.test.ts': "import { tmpdir } from 'node:os';\nconst roots = [tmpdir];",
    'bridge.fixture.mjs': "import os from 'os';\nexport const base = () => os.tmpdir();",
  };
  const expected = {
    'named.test.ts': ['mkdtemp'], 'renamed.test.ts': ['mkdtemp', 'mkdtempSync'], 'default.test.ts': ['mkdtemp', 'tmpdir'],
    'namespace.test.mts': ['tmpdir', 'tmpdir'], 'promises.test.mjs': ['mkdtemp', 'mkdtemp'], 'destructured.test.ts': ['mkdtempSync', 'mkdtemp'],
    'require.test.cjs': ['tmpdir', 'mkdtempSync', 'tmpdir'], 'dynamic.test.mjs': ['tmpdir', 'mkdtemp'], 'element.test.ts': ['tmpdir'],
    'reassigned.test.ts': ['tmpdir', 'tmpdir', 'tmpdir'], 'value.test.ts': ['tmpdir'], 'bridge.fixture.mjs': ['tmpdir'],
  };
  for (const [file, text] of Object.entries(planted)) assert.deepEqual(apis(text, file).sort(), expected[file].sort(), file);
  // Data and unrelated names are not uses: generated child source, comments, a local variable or property named tmpdir.
  const clean = [
    "const child = `require('node:os').tmpdir(); fs.mkdtempSync('x')`; // os.tmpdir() in a comment",
    "const tmpdir = '/fixture'; const o = { tmpdir: 1, mkdtemp() {} }; o.mkdtemp(); helper.tmpdir();",
    "import { temporaryDirectory } from '@xr-build/test-runner/temp';\nawait temporaryDirectory(t, { prefix: 'x' });",
    "import path from 'node:path';\npath.join('a', 'tmpdir');",
  ];
  for (const text of clean) assert.deepEqual(apis(text, 'clean.test.ts'), [], text);
});

test('temp usage guard has no grandfathered tests and pins reviewed production counts', async t => {
  const root = await temporaryDirectory(t, { prefix: 'guard' });
  const write = async (file, text) => { await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true }); await fs.writeFile(path.join(root, file), text); };
  await write('packages/control-panel/test/new.test.ts', "import os from 'node:os';\nos.tmpdir();");
  await write('packages/control-panel/src/panel.ts', "import os from 'node:os';\nos.tmpdir(); os.tmpdir(); os.tmpdir();");
  await write('packages/control-panel/src/job-staging.ts', "export const none = 1;");
  await write('tools/test-runner/temp.mjs', "import fs from 'node:fs';\nimport fsp from 'node:fs/promises';\nawait fsp.mkdtemp('a'); fs.mkdtempSync('b');");
  await write('native/host/tests/host_tests.cpp', 'GetTempPathW(MAX_PATH, tmp);');
  await write('native/new/tests/new_tests.cpp', 'auto t = std::filesystem::temp_directory_path();');
  const findings = checkTempUsage({ root, files: ['packages/control-panel/test/new.test.ts', 'packages/control-panel/src/panel.ts', 'packages/control-panel/src/job-staging.ts', 'tools/test-runner/temp.mjs'], native: ['native/host/tests/host_tests.cpp', 'native/new/tests/new_tests.cpp'] });
  assert.ok(findings.some(line => line.startsWith('native/new/tests/new_tests.cpp: direct native temp_directory_path')), 'a new native fixture site is refused');
  assert.ok(!findings.some(line => line.startsWith('native/host/tests/host_tests.cpp')), 'the reviewed native site is exact');
  assert.ok(findings.some(line => line.startsWith('packages/control-panel/test/new.test.ts:2: direct tmpdir')), 'a new test file is refused');
  assert.ok(findings.some(line => /src\/panel\.ts: tmpdir is used 3 time\(s\), reviewed for 2/.test(line)), 'a reviewed entry is exact, not a file exemption');
  assert.ok(findings.some(line => /src\/job-staging\.ts: mkdtemp is used 0 time\(s\), reviewed for 1/.test(line)), 'a removed use must update its entry');
  assert.ok(!findings.some(line => line.includes('tools/test-runner/temp.mjs')), 'the allocator itself is the reviewed entry');
  // No reviewed entry is a test file or a whole folder.
  for (const entry of REVIEWED) {
    // The only fixture entry is the standalone native bridge script, marked as such.
    if (entry.bridge) assert.match(entry.file, /^native\/[^/]+\/[^/]+\.fixture\.mjs$/, entry.file);
    else assert.doesNotMatch(entry.file, /(^|\/)test\/|\.test\.|fixture/, entry.file);
    assert.ok(entry.count > 0 && entry.reason.length > 20, entry.file);
  }
});

test('repository allocates temporary folders only through the helper and reviewed entries', () => {
  assert.deepEqual(checkTempUsage(), []);
});
