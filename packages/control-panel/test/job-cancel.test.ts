import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { JobRunner, JobRefused, JOB_CANCEL_POLICY, publishCancelState } from '../src/jobs.ts';
import { createDispatcher } from '../src/platform/routes.ts';
import { panelFeatures } from '../src/features/index.ts';
import { cancellableJob } from '../ui/features/console/rebuild-dialog.ts';

test('a running host rebuild can be cancelled: its process tree stops and the job becomes cancelled', async () => {
  const jobs = new JobRunner();
  const started = Date.now();
  const job = jobs.start('host-rebuild', null, 'rebuild app-host', async ctx => {
    // A child that would run for a minute, standing in for cmake and its MSBuild/compiler children.
    await ctx.run(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']);
    await ctx.run(process.execPath, ['-e', '0']);  // never reached after Cancel
  });
  await new Promise(resolve => setTimeout(resolve, 300));
  jobs.cancel(job.id);
  const ended = await jobs.wait(job);
  assert.equal(ended.state, 'cancelled');
  assert.equal(ended.error, 'Rebuild cancelled');
  assert.equal(ended.cancelling, true);
  assert.ok(Date.now() - started < 20000, 'Cancel does not wait for the build to finish');
  assert.equal(ended.lines.filter(line => line.startsWith('> ')).length, 1, 'no further step starts after Cancel');
  assert.throws(() => jobs.cancel(job.id), JobRefused, 'an ended job cannot be cancelled again');
  assert.deepEqual(jobs.active(), []);
  assert.equal(jobs.clearFinished(), 1, 'cancelled jobs are terminal and clearable');
});

test('only cancellable jobs accept Cancel, and the rebuild dialog offers it while a rebuild runs', async () => {
  const jobs = new JobRunner();
  let release = () => {};
  const job = jobs.start('publication', 'app', 'publish: app', () => new Promise<void>(resolve => { release = resolve; }));
  assert.throws(() => jobs.cancel(job.id), /cannot be cancelled: Publishing changes a live site/);
  release(); await jobs.wait(job);
  const ui = path.resolve(import.meta.dirname, '../ui');
  const dialog = await fs.readFile(path.join(ui, 'features/console/rebuild-dialog.ts'), 'utf8');
  const markup = await fs.readFile(path.join(ui, 'features/console/rebuild-dialog-view.tsx'), 'utf8');
  const progress = await fs.readFile(path.join(ui, 'design-system/composites/progress.tsx'), 'utf8');
  assert.match(markup, /cancel: part\('cancel'\)/);
  assert.match(progress, /<Button className="action-button" disabled hidden=\{state !== 'running'\} \{\.\.\.\(parts\.cancel as object\)\}>Cancel</);
  assert.match(dialog, /const cancellable = presentation\.running && cancellableJob\(job\)/);
  assert.match(dialog, /\/api\/jobs\/\$\{id\}\/cancel/);
  const cancel = createDispatcher(panelFeatures.jobs.routes({ jobs, revision: () => 'panel:0' })).match('POST', 'jobs/1/cancel');
  assert.equal(cancel?.route.feature, 'jobs');
  assert.deepEqual(cancel?.params, { id: '1' });
});

test('core native-library setup can be cancelled; the elevated toolchain installer cannot', async () => {
  const jobs = new JobRunner();
  const libraries = jobs.start('desktop-setup', null, 'install core native libraries', async ctx => {
    await ctx.run(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']);
  });
  libraries.setupAction = 'native-deps'; publishCancelState(libraries);
  await new Promise(resolve => setTimeout(resolve, 300));
  jobs.cancel(libraries.id);
  const ended = await jobs.wait(libraries);
  assert.equal(ended.state, 'cancelled');
  assert.equal(ended.error, 'Setup cancelled');

  let release = () => {};
  const toolchain = jobs.start('desktop-setup', null, 'install desktop build tools', () => new Promise<void>(resolve => { release = resolve; }));
  toolchain.setupAction = 'toolchain'; publishCancelState(toolchain);
  assert.throws(() => jobs.cancel(toolchain.id), /cannot be cancelled/);
  release(); await jobs.wait(toolchain);

  assert.equal(cancellableJob(libraries), true, 'the panel reads the published cancel state');
  assert.equal(cancellableJob(toolchain), false);
  assert.match(toolchain.cancelBlocked!, /its own Cancel/);
});

test('a Run being prepared can be cancelled: its step stops and the job ends cancelled', async () => {
  const jobs = new JobRunner();
  for (const kind of ['run', 'preview-run'] as const) {
    const job = jobs.start(kind, 'app', 'prepare and run: app', async ctx => { await ctx.run(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']); });
    await new Promise(resolve => setTimeout(resolve, 300));
    jobs.cancel(job.id);
    const ended = await jobs.wait(job);
    assert.equal(ended.state, 'cancelled', kind);
    assert.equal(ended.error, 'Run cancelled');
  }
  assert.equal(cancellableJob({ cancellable: true }), true);
  const sources = await Promise.all(['panel.ts', 'features/run/launch-core.ts'].map(file => fs.readFile(path.resolve(import.meta.dirname, '../src', file), 'utf8')));
  assert.equal((sources.join('\n').match(/(?:this|h)\.cancellableLaunch\(ctx,/g) ?? []).length, 4, 'every Run job stops what it started when cancelled');
});

test('cancel contract: every job kind can be cancelled unless it states why; queued jobs always can', async () => {
  const blocked = Object.entries(JOB_CANCEL_POLICY).filter(([, policy]) => policy !== true).map(([kind]) => kind);
  assert.deepEqual(blocked, ['publication'], 'only publishing a live site refuses Cancel');
  const jobs = new JobRunner();
  for (const kind of ['web-build', 'package', 'source-export', 'icon-render', 'cache-cleanup', 'tool-setup', 'packager-setup', 'mesh-setup', 'project-refresh'] as const) {
    const job = jobs.start(kind, `p-${kind}`, kind, async ctx => { await ctx.run(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)']); });
    assert.equal(job.cancellable, true, kind);
    await new Promise(resolve => setTimeout(resolve, 150));
    jobs.cancel(job.id);
    assert.equal((await jobs.wait(job)).state, 'cancelled', kind);
  }
  // A body that finishes its work after Cancel still ends cancelled.
  const late = jobs.start('web-build', 'late', 'late', async () => { await new Promise(resolve => setTimeout(resolve, 200)); return 'done anyway'; });
  await new Promise(resolve => setTimeout(resolve, 20));
  jobs.cancel(late.id);
  assert.equal((await jobs.wait(late)).state, 'cancelled');
});
