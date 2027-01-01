import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { parse, stringify } from 'yaml';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { pluginDiscoverySnapshot } from '../src/plugin-discovery.ts';
import { embeddedServiceReadiness, SERVICE_RECEIPT, serviceStateRoot, setupEmbeddedServices } from '../src/service-artifacts.ts';

// The forced-scan speed fix must not hide a changed file, even when the file's modification time is restored.
test('forced discovery rejects changes behind a previously ready component fingerprint', { timeout: 60_000 }, async t => {
  const scratch = await temporaryDirectory(t, { prefix: 'component-reuse' });
  const core = path.join(scratch, 'core'), workspace = path.join(scratch, 'workspace');
  const embedded = path.join(core, 'embedded'), plugin = 'plugins/publisher-webxr';
  await fs.mkdir(workspace);
  await fs.cp(path.join(REPO, 'embedded', plugin), path.join(embedded, plugin), { recursive: true });
  await fs.copyFile(path.join(REPO, 'embedded/package.json'), path.join(embedded, 'package.json'));
  const publishedLock = parse(await fs.readFile(path.join(REPO, 'embedded/pnpm-lock.yaml'), 'utf8'));
  await fs.writeFile(path.join(embedded, 'pnpm-workspace.yaml'), "packages:\n  - 'projects/*/*'\n  - 'plugins/*'\n");
  await fs.writeFile(path.join(embedded, 'pnpm-lock.yaml'), stringify({ lockfileVersion: publishedLock.lockfileVersion, settings: publishedLock.settings,
    importers: { '.': publishedLock.importers['.'], [plugin]: publishedLock.importers[plugin] } }));
  const relative = 'packages/runtime/src/cursor-style-labels.ts', source = path.join(core, relative);
  await fs.mkdir(path.dirname(source), { recursive: true });
  const labels = await fs.readFile(path.join(REPO, relative), 'utf8'), changedLabels = labels.replace("system: 'System'", "system: 'Native'");
  assert.notEqual(changedLabels, labels);
  assert.equal(Buffer.byteLength(changedLabels), Buffer.byteLength(labels));
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const installLabels = async (version: string) => { await fs.writeFile(source, version); await fs.utimes(source, timestamp, timestamp); };
  await installLabels(labels);
  const ctx: JobContext = { line() {}, async run(command, args, options) {
    const output: string[] = [];
    assert.equal(await runProcess(command, args, line => output.push(line), options), 0, output.join('\n'));
  } };
  const scan = (reading?: ReturnType<typeof embeddedServiceReadiness>) => pluginDiscoverySnapshot(core, workspace, undefined, reading);
  const ready = async (generation: string) => {
    const snapshot = await scan();
    assert.equal(snapshot.problem, null);
    assert.ok(snapshot.roots.includes(path.join(generation, plugin)));
  };
  const stale = async (reason: string, reading?: ReturnType<typeof embeddedServiceReadiness>) => {
    const snapshot = await scan(reading);
    assert.equal(snapshot.problemCode, 'rebuild-required', reason);
  };

  const first = await setupEmbeddedServices(core, workspace, ctx);
  const receipt = path.join(serviceStateRoot(core, workspace), SERVICE_RECEIPT), originalReceipt = await fs.readFile(receipt);
  await ready(first.runtime);
  await ready(first.runtime);

  const versionFile = path.join(embedded, plugin, 'xrb-plugin.json'), firstVersion = await fs.readFile(versionFile, 'utf8');
  const declaration = JSON.parse(firstVersion);
  const [major, minor, patch] = (declaration.version as string).split('.').map(Number);
  await fs.writeFile(versionFile, JSON.stringify({ ...declaration, version: `${major}.${minor}.${patch! + 1}` }));
  await stale('a plugin source edit invalidates the first build');
  const second = await setupEmbeddedServices(core, workspace, ctx);
  assert.notEqual(second.runtime, first.runtime);
  await ready(second.runtime);

  await fs.writeFile(versionFile, firstVersion);
  await fs.writeFile(receipt, originalReceipt);
  await ready(first.runtime);
  await ready(first.runtime);

  const before = await fs.stat(source);
  await installLabels(changedLabels);
  assert.equal((await fs.stat(source)).mtimeMs, before.mtimeMs);
  await stale('a same-size edit with restored mtime still invalidates the fingerprint');

  await installLabels(labels);
  await ready(first.runtime);
  const readiness = embeddedServiceReadiness(core, workspace, async (label, work) => {
    const result = await work();
    if (label === 'component inputs and plan' && (await fs.readFile(source, 'utf8')) === labels) await installLabels(changedLabels);
    return result;
  });
  await stale('an edit after the content proof but before scan completion must not return ready', readiness);

  await installLabels(labels);
  await ready(first.runtime);
  const installedModule = path.join(first.runtime, plugin, 'src/local-service.mjs');
  let editedOutput = false;
  const installedRead = embeddedServiceReadiness(core, workspace, async (label, work) => {
    const result = await work();
    if (label === 'installed component inventory' && !editedOutput) {
      editedOutput = true;
      await fs.appendFile(installedModule, '\n// Edited during discovery\n');
    }
    return result;
  });
  const changedOutput = await scan(installedRead);
  assert.match(changedOutput.problem ?? '', /Installed application component output changed or is unsafe/);
});
