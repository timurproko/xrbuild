import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { JobRunner, JobRefused } from '../src/jobs.ts';

test('a running host rebuild can be cancelled: its process tree stops and the job becomes cancelled', async () => {
  const jobs = new JobRunner();
  const started = Date.now();
  const job = jobs.start('host-rebuild', null, 'rebuild xrb-host', async ctx => {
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
  const job = jobs.start('web-build', 'app', 'build: app', () => new Promise<void>(resolve => { release = resolve; }));
  assert.throws(() => jobs.cancel(job.id), /cannot be cancelled/);
  release(); await jobs.wait(job);
  const ui = path.resolve(import.meta.dirname, '../ui');
  const dialog = await fs.readFile(path.join(ui, 'rebuild-dialog.js'), 'utf8');
  assert.match(dialog, /data-xrb-rebuild-cancel disabled>Cancel</);
  assert.match(dialog, /const cancellable = presentation\.running && \['host-rebuild', 'update'\]\.includes\(job\?\.kind\)/);
  assert.match(dialog, /\/api\/jobs\/\$\{id\}\/cancel/);
  const panel = await fs.readFile(path.resolve(import.meta.dirname, '../src/panel.ts'), 'utf8');
  assert.match(panel, /api\[0\] === 'jobs' && api\[2\] === 'cancel'/);
});
