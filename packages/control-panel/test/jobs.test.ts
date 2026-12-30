import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { JobRefused, JobRunner, LineSplitter, MAX_LINES } from '../src/jobs.ts';

const node = process.execPath;

test('splits streamed output into lines, including \\r progress', () => {
  const lines: string[] = [];
  const s = new LineSplitter((l) => lines.push(l));
  s.push('one\r\ntw');
  s.push('o\nprogress 10%\rprogress 20%\r');
  s.push('\n\nlast');
  s.flush();
  assert.deepEqual(lines, ['one', 'two', 'progress 10%', 'progress 20%', 'last']);
});

test('runs a process, keeps its output, reports success', async () => {
  const jobs = new JobRunner();
  const job = jobs.start('web-build', 'apps/a', 'web build: A', (ctx) => ctx.run(node, ['-e', 'console.log("built"); console.error("warn")']));
  assert.equal(job.state, 'running');
  const done = await jobs.wait(job);
  assert.equal(done.state, 'done');
  assert.equal(done.exitCode, 0);
  assert.ok(done.lines.includes('built') && done.lines.includes('warn'));
});

test('publication jobs retain explicit operation and identity metadata', async () => {
  const jobs = new JobRunner();
  const publication = { enabled: true, publisher: 'web', id: 'one', slug: 'demo', routes: { web: 'demo' } };
  const job = jobs.start('publication', 'apps/a', 'publication: A', async () => {}, 'unpublish', publication);
  assert.equal(job.operation, 'unpublish');
  assert.deepEqual(jobs.list()[0]?.publication, publication);
  await jobs.wait(job);
});

test('publication jobs queue in order, reserve their projects and continue after failure', async () => {
  const jobs = new JobRunner();
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const first = jobs.start('publication', 'apps/a', 'publish: A', async () => { order.push('a:start'); await gate; order.push('a:end'); }, 'publish');
  const second = jobs.start('publication', 'apps/b', 'publish: B', async () => { order.push('b'); }, 'publish');
  const third = jobs.start('publication', 'apps/c', 'unpublish: C', async () => { order.push('c'); throw new Error('remote failed'); }, 'unpublish');
  const fourth = jobs.start('publication', 'apps/d', 'publish: D', async () => { order.push('d'); }, 'publish');
  assert.equal(first.state, 'running');
  assert.equal(second.state, 'queued');
  assert.equal(third.state, 'queued');
  assert.equal(fourth.state, 'queued');
  assert.match(second.lines.join('\n'), /Waiting for the current publication job/);
  const build = jobs.start('web-build', 'apps/b', 'build: B', async () => { order.push('build b'); });
  assert.equal(build.state, 'queued', 'queued publication reserves its output: the build of that app waits behind it');
  assert.equal(jobs.clearFinished(), 0, 'queued jobs are not cleared');
  release();
  await Promise.all([first, second, third, fourth, build].map((job) => jobs.wait(job)));
  // B's build waited for B's publication; it then starts beside C's (asked for earlier, so C starts first).
  assert.deepEqual(order, ['a:start', 'a:end', 'b', 'c', 'build b', 'd']);
  assert.equal(third.state, 'failed');
  assert.equal(fourth.state, 'done');
  assert.match(second.lines.join('\n'), /Starting queued publication job/);
  assert.equal(jobs.active().length, 0);
});

test('a non-zero exit fails the job with the exit code', async () => {
  const jobs = new JobRunner();
  const done = await jobs.wait(jobs.start('web-build', 'apps/a', 'web build: A', (ctx) => ctx.run(node, ['-e', 'console.log("x"); process.exit(3)'])));
  assert.equal(done.state, 'failed');
  assert.equal(done.exitCode, 3);
  assert.match(done.error!, /exit code 3/);
  assert.match(done.lines.at(-1)!, /FAILED/);
});

// Bug: a dev panel under a deep folder lost its preparation to an unhandled 'read ENOTCONN' that named no folder.
test('a command whose working folder is missing fails its job naming the command and the folder', async (t) => {
  const folder = path.join(await temporaryDirectory(t, { prefix: 'job-cwd' }), 'removed-snapshot');
  const jobs = new JobRunner();
  const done = await jobs.wait(jobs.start('web-build', 'apps/a', 'web build: A', (ctx) => ctx.run(node, ['-e', ''], { cwd: folder })));
  assert.equal(done.state, 'failed');
  assert.equal(done.error, `Could not start ${node} in ${folder}: the folder does not exist`);
  assert.equal(done.lines.at(-1), `FAILED: ${done.error}`);
});

test('a command in a folder longer than Windows starts programs in fails its job instead of ending the process', { skip: process.platform !== 'win32' }, async (t) => {
  let folder = await temporaryDirectory(t, { prefix: 'job-cwd' });
  while (folder.length < 270) folder = path.join(folder, 'dev-snapshot-of-the-workspace');
  await fs.mkdir(folder, { recursive: true });
  const jobs = new JobRunner();
  const done = await jobs.wait(jobs.start('web-build', 'apps/a', 'web build: A', (ctx) => ctx.run(node, ['-e', ''], { cwd: folder })));
  assert.equal(done.state, 'failed');
  assert.equal(done.error, `Could not start ${node} in ${folder}: the folder is ${folder.length} characters long, and Windows starts programs only in folders of up to 258 characters; use a shorter folder`);
});

test('concurrency: one job per kind; publication, package and web build never overlap: the later one queues', async () => {
  const jobs = new JobRunner();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const live = new Set<string>(), overlaps: string[] = [];
  const body = (name: string, wait?: Promise<void>) => async () => { for (const other of live) overlaps.push(`${other}+${name}`); live.add(name); await wait; live.delete(name); };
  const pkg = jobs.start('package', 'apps/a', 'package: A', body('package A', gate));
  const other = jobs.start('web-build', 'apps/b', 'web build: B', body('build B'));
  assert.equal(other.state, 'running', 'a job that conflicts with nothing active starts at once');
  await jobs.wait(other);
  const queued = [
    jobs.start('package', 'apps/b', 'package: B', body('package B')),
    jobs.start('web-build', 'apps/a', 'web build: A', body('build A')),
    jobs.start('publication', 'apps/a', 'publish: A', body('publish A')),
    jobs.start('packager-setup', 'apps/b', 'setup: B', body('setup B')),
    jobs.start('host-rebuild', null, 'rebuild', body('rebuild')),
  ];
  for (const job of queued) { assert.equal(job.state, 'queued', `${job.title} waits`); assert.ok(job.waitingFor, `${job.title} names the job it waits for`); }
  assert.equal(queued[0]!.waitingFor, 'package: A');
  release();
  await Promise.all([pkg, ...queued].map(job => jobs.wait(job)));
  assert.deepEqual([pkg, ...queued].map(job => job.state), ['done', 'done', 'done', 'done', 'done', 'done']);
  const unsafe = [['package A', 'package B'], ['package A', 'build A'], ['package A', 'publish A'], ['package A', 'setup B'], ['package A', 'rebuild'],
    ['package B', 'setup B'], ['package B', 'rebuild'], ['build A', 'publish A']];
  assert.deepEqual(overlaps.filter(pair => unsafe.some(([a, b]) => pair === `${a}+${b}` || pair === `${b}+${a}`)), [], `no unsafe pair ever ran together (${overlaps})`);
});

test('native rebuild and package/icon jobs never overlap, in either order: the later one queues', async () => {
  for (const kind of ['package', 'icon-render'] as const) {
    const jobs = new JobRunner();
    let release!: () => void;
    let gate = new Promise<void>(resolve => { release = resolve; });
    const rebuild = jobs.start('host-rebuild', null, 'rebuild', () => gate);
    const waiting = jobs.start(kind, 'app', kind, async () => {});
    assert.equal(waiting.state, 'queued');
    release(); await jobs.wait(rebuild); await jobs.wait(waiting);
    assert.equal(waiting.state, 'done');
    gate = new Promise<void>(resolve => { release = resolve; });
    const other = jobs.start(kind, 'app', kind, () => gate);
    const rebuildAfter = jobs.start('host-rebuild', null, 'rebuild', async () => {});
    assert.equal(rebuildAfter.state, 'queued');
    release(); await jobs.wait(other); await jobs.wait(rebuildAfter);
    assert.equal(rebuildAfter.state, 'done');
  }
});

test('queue: a second job while one runs is queued and starts by itself when the first ends, in order', async () => {
  const jobs = new JobRunner(), order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  const rebuild = jobs.start('web-build', 'launcher', 'rebuild: Launcher', async () => { order.push('rebuild'); await gate; });
  const run = jobs.start('run', 'launcher', 'prepare and run: Launcher', async () => { order.push('run'); });
  const pkg = jobs.start('package', 'other', 'package: Other', async () => { order.push('package'); });
  const icon = jobs.start('icon-render', 'third', 'icon: Third', async () => { order.push('icon'); });
  assert.deepEqual([rebuild.state, run.state, pkg.state, icon.state], ['running', 'queued', 'queued', 'queued']);
  assert.equal(run.waitingFor, 'rebuild: Launcher');
  assert.equal(pkg.waitingFor, 'prepare and run: Launcher', 'the package waits for the Run queued before it (order kept)');
  assert.match(run.lines.join('\n'), /Queued: waiting for rebuild: Launcher/);
  release();
  await Promise.all([run, pkg, icon].map(job => jobs.wait(job)));
  assert.deepEqual(order, ['rebuild', 'run', 'package', 'icon'], 'in the order they were asked for');
  assert.ok([run, pkg, icon].every(job => job.state === 'done' && job.waitingFor === null));
});

test('queue: the same action for the same app attaches to the queued or running job instead of adding a second', async () => {
  const jobs = new JobRunner();
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  let builds = 0;
  const running = jobs.start('web-build', 'launcher', 'build: Launcher', async () => { builds++; await gate; });
  assert.equal(jobs.start('web-build', 'launcher', 'build: Launcher', async () => { builds++; }), running, 'running: the same job');
  const queued = jobs.start('package', 'launcher', 'package: Launcher', async () => {});
  assert.equal(jobs.start('package', 'launcher', 'package: Launcher', async () => {}), queued, 'queued: the same job');
  assert.notEqual(jobs.start('package', 'other', 'package: Other', async () => {}), queued, 'another app is another job');
  const dev = jobs.start('run', 'launcher', 'prepare and run: Launcher', async () => {}, null, null, null, { key: 'run:launcher:dev' });
  assert.notEqual(jobs.start('run', 'launcher', 'prepare and run: Launcher', async () => {}, null, null, null, { key: 'run:launcher:built' }), dev, 'an explicit key tells actions apart');
  assert.equal(jobs.start('run', 'launcher', 'prepare and run: Launcher', async () => {}, null, null, null, { key: 'run:launcher:dev' }), dev);
  assert.equal(jobs.active().length, 5);
  release();
  await Promise.all(jobs.active().map(job => jobs.wait(job)));
  assert.equal(builds, 1, 'one build');
});

test('queue: Cancel ends a queued job at once; the jobs behind it move up', async () => {
  const jobs = new JobRunner(), order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  const first = jobs.start('host-rebuild', null, 'rebuild', async () => { order.push('rebuild'); await gate; });
  const second = jobs.start('package', 'a', 'package: A', async () => { order.push('package A'); });
  const third = jobs.start('icon-render', 'b', 'icon: B', async () => { order.push('icon B'); });
  assert.equal(second.cancellable, true, 'a queued job can be cancelled');
  jobs.cancel(second.id);
  assert.equal(second.state, 'cancelled');
  assert.match(second.error!, /cancelled before it started/);
  assert.equal(third.state, 'queued');
  assert.equal(third.waitingFor, 'rebuild', 'it now waits for the rebuild only');
  release();
  await jobs.wait(third);
  assert.deepEqual(order, ['rebuild', 'icon B'], 'the cancelled job never ran');
});

test('queue: after a failure the queued job still runs, unless it needs the failed job\'s output; it then fails naming it', async () => {
  const jobs = new JobRunner(), order: string[] = [];
  let fail!: () => void;
  const gate = new Promise<void>((_r, reject) => (fail = () => reject(new Error('vite failed'))));
  const build = jobs.start('web-build', 'launcher', 'rebuild: Launcher', () => gate);
  const run = jobs.start('run', 'launcher', 'prepare and run: Launcher', async () => { order.push('run'); });
  const otherBuild = jobs.start('web-build', 'other', 'build: Other', async () => { order.push('build other'); });
  const pkg = jobs.start('package', 'other', 'package: Other', async () => { order.push('package other'); });
  fail();
  await Promise.all([build, run, otherBuild, pkg].map(job => jobs.wait(job)));
  assert.equal(build.state, 'failed');
  assert.equal(run.state, 'failed', 'the Run needs the app build that failed');
  assert.equal(run.error, 'Not started: it needs the output of "rebuild: Launcher", which failed. Try again.');
  assert.equal(otherBuild.state, 'done', 'another app\'s build still runs');
  assert.equal(pkg.state, 'done', 'and its package');
  assert.deepEqual(order, ['build other', 'package other']);
});

test('queue: an update, desktop setup or cache maintenance still refuses, and nothing queues behind one', async () => {
  for (const kind of ['update', 'desktop-setup', 'cache-cleanup'] as const) {
    const jobs = new JobRunner();
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const build = jobs.start('web-build', 'a', 'build: A', () => gate);
    assert.throws(() => jobs.start(kind, null, kind, async () => {}), JobRefused, `${kind} does not queue`);
    release(); await jobs.wait(build);
    const maintenance = jobs.start(kind, null, kind, () => new Promise<void>(r => (release = r)));
    assert.throws(() => jobs.start('web-build', 'a', 'build: A', async () => {}), JobRefused, `nothing queues behind ${kind}`);
    release(); await jobs.wait(maintenance);
  }
});

test('clearing forgets finished jobs and keeps running ones', async () => {
  const jobs = new JobRunner();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await jobs.wait(jobs.start('web-build', 'apps/a', 'done one', async () => {}));
  await jobs.wait(jobs.start('package', 'apps/a', 'failed one', async () => { throw new Error('x'); }));
  const running = jobs.start('host-rebuild', null, 'running one', () => gate);
  assert.equal(jobs.clearFinished(), 2);
  assert.deepEqual(jobs.list().map((j) => j.title), ['running one']);
  release();
  await jobs.wait(running);
});

test('clearing job history keeps only the latest maintenance attempt for recovery', async () => {
  const jobs = new JobRunner();
  const rebuild = await jobs.wait(jobs.start('web-build', 'apps/a', 'rebuild: A', async () => { throw new Error('x'); }));
  await jobs.wait(jobs.start('web-build', 'apps/a', 'build: A', async () => {}));
  let release!: () => void;
  const active = jobs.start('package', 'apps/a', 'package: A', () => new Promise<void>(r => { release = r; }));
  assert.equal(jobs.clearFinished(), 2);
  assert.equal(jobs.get(rebuild.id), undefined);
  assert.deepEqual(jobs.active().map(j => j.id), [active.id]);
  assert.deepEqual(jobs.latestMaintenance(), { id: rebuild.id, kind: 'web-build', state: 'failed' });
  release(); await jobs.wait(active);
  const update = await jobs.wait(jobs.start('update', null, 'Update', async () => { throw new Error('y'); }));
  jobs.clearFinished();
  assert.deepEqual(jobs.latestMaintenance(), { id: update.id, kind: 'update', state: 'failed' });
});

test('keeps at most MAX_LINES lines per job', async () => {
  const jobs = new JobRunner();
  const done = await jobs.wait(jobs.start('web-build', null, 'many', async (ctx) => {
    for (let i = 0; i < MAX_LINES + 50; i++) ctx.line(`line ${i}`);
  }));
  assert.equal(done.lines.length, MAX_LINES);
  assert.equal(done.lines.at(-1), `line ${MAX_LINES + 49}`);
});

test('job output has no terminal colour codes', async () => {
  const { stripAnsi } = await import('../src/jobs.ts');
  assert.equal(stripAnsi('[32m✓ built in 1.66s[39m'), '✓ built in 1.66s');
  assert.equal(stripAnsi('[2mdist/[22m[36massets/a.js[39m'), 'dist/assets/a.js');
});
