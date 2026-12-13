import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { coreSnapshot, dependencyProblems } from '@xr-build/panel-bootstrap';
import { repo } from './scan.mjs';

test('published entries resolve from their declared consumers', () => {
  const consumers = {
    'packages/control-panel': ['@xr-build/control-panel/managed-recorded-input', '@xr-build/test-runner/temp', '@app/runtime/core', '@app/runtime/testing', '@xr-build/sdk/testing', '@xr-build/charts/testing', '@xr-build/ui-kit/testing', '@xr-build/app-icon', '@xr-build/desktop-package', '@xr-build/desktop-package/testing', '@xr-build/dev-panel', '@xr-build/embedded-tools'],
    'packages/ui-kit': ['@xr-build/react/testing'],
    'packages/desktop-package': ['@xr-build/control-panel/packaging', '@xr-build/control-panel/testing'],
    'tools/dev-panel': ['@xr-build/control-panel/dev', '@xr-build/control-panel/packaging', '@xr-build/test-runner/native', '@xr-build/test-runner', '@xr-build/test-runner/wipe', '@xr-build/test-runner/legacy-temp'],
  };
  for (const [consumer, entries] of Object.entries(consumers)) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `for (const name of ${JSON.stringify(entries)}) console.log(import.meta.resolve(name));`], { cwd: path.join(repo, consumer), encoding: 'utf8' });
    assert.equal(child.status, 0, `${consumer}: ${child.stderr}`);
    assert.equal(child.stdout.trim().split(/\r?\n/).length, entries.length);
  }
});
test('bootstrap accepts the complete public dependency graph', () => {
  const graph = coreSnapshot(repo);
  assert.deepEqual(dependencyProblems(graph), [], 'Every declared production entry resolves, including subpath-only services.');
  for (const name of ['@xr-build/plugin-api', '@xr-build/module-boundaries', '@xr-build/dev-panel', '@xr-build/embedded-tools']) {
    assert.ok(graph.packages.some(p => p.manifest.name === name), name);
  }
});

test('temporary folders come only from the test helper and reviewed production entries', async () => {
  const { checkTempUsage } = await import('@xr-build/test-runner/check-temp-usage');
  assert.deepEqual(checkTempUsage({ root: repo }), []);
});
