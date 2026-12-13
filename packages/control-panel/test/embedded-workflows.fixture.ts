// Explicit public application smoke test; separate from the fast *.test.ts suite.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { Panel } from '../src/panel.ts';
import { EventHub } from '../src/http.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { buildInventory } from '../src/embedded-inputs.ts';
import { effectiveInputFingerprint, effectiveProjectOutput } from '../src/embedded-project-output.ts';

test('normal embedded workflow builds the real public launcher with frozen public dependencies and no product writes', { timeout: 180000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  // Containment still uses canonical paths. Short actual directory names leave room
  // for the copied dependency graph and nested bundler executables on Windows.
  const root = await fs.realpath(await fs.mkdtemp(path.join(scratch, 'e-')));
  const workspace = path.join(root, 'i'), projects = path.join(root, 'p');
  await fs.mkdir(workspace); await fs.mkdir(projects);
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const before = (await buildInventory(path.join(REPO, 'embedded'))).fingerprint;
  const p = (await discoverProjectCatalog(REPO, workspace, projects)).projects.find(p => p.key === 'bundled:launcher')!.project;
  assert.ok(p.manifest?.scripts?.build);
  const panel = new Panel(REPO, workspace, new EventHub(), projects);
  await panel.prepareCatalogIcons(p);
  const iconJobs = panel.jobs.list().filter(job => job.projectId === 'bundled:ui-kit');
  assert.ok(iconJobs.length > 0, 'cold catalog preparation builds the authored UI Kit icon');
  for (const iconJob of iconJobs) assert.equal(iconJob.state, 'done', iconJob.error ?? iconJob.lines.join('\n'));
  const showcase = (await discoverProjectCatalog(REPO, workspace, projects)).projects.find(p => p.key === 'bundled:ui-kit')!.project;
  const model = await effectiveProjectOutput(REPO, workspace, showcase);
  await fs.access(path.join(model.entry, 'icon.js'));
  const job = panel.rebuildApp(p); await panel.jobs.wait(job);
  await fs.writeFile(path.join(scratch, 'public-project-workflow.log'), job.lines.join('\n'));
  assert.equal(job.state, 'done', job.error ?? job.lines.slice(-20).join('\n'));
  const effective = (await discoverProjectCatalog(REPO, workspace, projects)).projects.find(p => p.key === 'bundled:launcher')!.project;
  const output = await effectiveProjectOutput(REPO, workspace, effective);
  assert.match(await fs.readFile(path.join(output.entry, 'index.html'), 'utf8'), /app-icon/);
  assert.ok(effective.dir.startsWith(path.join(projects, '.xrb/embedded-projects')));
  assert.match(await effectiveInputFingerprint(REPO, effective), /^[a-f0-9]{64}$/);
  const runtimeSource = path.join(effective.workingRoot!, '.app-runtime/src/index.ts');
  const original = await fs.readFile(runtimeSource, 'utf8');
  try {
    await fs.appendFile(runtimeSource, '\n// unexpected runtime modification\n');
    await assert.rejects(effectiveInputFingerprint(REPO, effective), /Managed app runtime is missing or changed/);
  } finally { await fs.writeFile(runtimeSource, original); }
  await effectiveProjectOutput(REPO, workspace, effective);
  assert.equal((await buildInventory(path.join(REPO, 'embedded'))).fingerprint, before);
  await assert.rejects(panel.deleteProject(effective), /cannot be deleted/);
});
