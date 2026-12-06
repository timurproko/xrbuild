import assert from 'node:assert/strict';
import { test } from 'node:test';
import { progressReport, timedCheck } from '../src/progress-report.ts';
import { JobRunner, MAX_LINES, type Job } from '../src/jobs.ts';
import { keptJobLine, lineProgress, pipelineStage, progressText, stageProgress, trimJobLines } from '../ui/job-lines.js';
import { jobLineProgress, rebuildPresentation } from '../ui/rebuild-dialog.js';

const MB = 1024 * 1024;

test('progress lines follow the packaging line: count of total, percent, MB, MB/s, time left, item; at most every 5 s or 10 %', () => {
  let clock = 0;
  const lines: string[] = [];
  const report = progressReport({ log: line => lines.push(line), phase: 'stage', activity: 'copying', files: 22900, bytes: 22900 * MB, now: () => clock });
  for (let i = 1; i <= 22900; i++) { clock += 10; report.add(MB, `runtime/file-${i}.bin`); }
  report.finish();
  assert.equal(lines[0], 'stage: copying [1/22,900]  0.0%  1 MB  100 MB/s  ~229 s left  runtime/file-1.bin', 'the first file is reported at once');
  assert.equal(lines[1], 'stage: copying [501/22,900]  2.2%  501 MB  100 MB/s  ~224 s left  runtime/file-501.bin', 'then once 5 s have passed');
  const progress = lines.slice(0, -1);
  assert.ok(progress.length <= 1 + 229000 / 5000 + 10, `rate-limited: ${progress.length} lines for 22,900 files`);
  assert.ok(progress.every(line => !line.includes('\n') && /^stage: copying \[[\d,]+\/22,900\]  \d+\.\d%  [\d,]+ MB  [\d,]+ MB\/s  ~[\d,]+ s left  runtime\/file-\d+\.bin$/.test(line)), 'one line each, same fields and order');
  assert.equal(lines.at(-1), 'stage: copying done: 22,900 files, 22,900 MB in 229 s');
  report.add(MB, 'late'); report.finish();
  assert.equal(lines.at(-1), 'stage: copying done: 22,900 files, 22,900 MB in 229 s', 'nothing after the closing line');

  // Large files cross a tenth of the bytes faster than 5 s: each tenth is reported, never more than one line per tenth.
  clock = 0; lines.length = 0;
  const big = progressReport({ log: line => lines.push(line), phase: 'resolve', activity: 'checking payloads', files: 44, bytes: 44 * 50 * MB, now: () => clock });
  for (let i = 1; i <= 44; i++) { clock += 100; big.add(50 * MB, `payload-${i}`); }
  assert.ok(lines.length >= 10 && lines.length <= 12, `${lines.length} lines for ten tenths`);

  // Without totals the line counts what is done and keeps the same order, with no percentage or time left.
  clock = 0; lines.length = 0;
  const open = progressReport({ log: line => lines.push(line), phase: 'resolve', activity: 'checking payloads', now: () => clock });
  clock = 1000; open.add(3 * MB, 'tools/run.exe'); clock = 2000; open.finish();
  assert.deepEqual(lines, ['resolve: checking payloads [1]  3 MB  3 MB/s  tools/run.exe', 'resolve: checking payloads done: 1 files, 3 MB in 2.0 s']);
});

test('plugin checks say how long they took, or after how long they failed', async () => {
  const lines: string[] = [];
  let clock = 0;
  assert.equal(await timedCheck(line => lines.push(line), 'plugin soma', async () => { clock = 2500; return 7; }, () => clock), 7);
  await assert.rejects(timedCheck(line => lines.push(line), 'prerequisites', async () => { clock = 14000; throw new Error('changed'); }, () => clock), /changed/);
  assert.deepEqual(lines, ['check plugin soma: done in 2.5 s', 'check prerequisites: failed after 12 s']);
});

test('job lines know their stage and progress, and the subtitle names the activity with its count', () => {
  assert.equal(pipelineStage('pipeline: target station'), 'target');
  assert.equal(pipelineStage('pipelines: target'), null);
  assert.deepEqual(stageProgress('target'), { at: 4, total: 4 });
  assert.equal(stageProgress('later'), null);
  assert.deepEqual(lineProgress('stage: copying [12,400/22,900]  37.4%  1,482 MB  52 MB/s  ~48 s left  runtime/a.dll'), { phase: 'stage', activity: 'copying', at: 12400, total: 22900 });
  assert.deepEqual(lineProgress('resolve: checking payloads [7]  3 MB  3 MB/s  x'), { phase: 'resolve', activity: 'checking payloads', at: 7, total: null });
  assert.equal(lineProgress('stage: copying done: 22,900 files, 3,779 MB in 230 s'), null, 'a closing line ends the activity');
  const entry = '[17938/22186]  22.2%      839 MB     6 MB/s  ~490 s left  files/67E70861C7ECD67E104F5CDDE9979560';
  assert.deepEqual(lineProgress(entry, 'target'), { phase: 'target', activity: 'writing the archive', at: 17938, total: 22186 });
  assert.equal(lineProgress(entry, 'stage'), undefined, 'a bracketed count counts as the archive only in the target stage');
  assert.equal(lineProgress('compiling'), undefined);
  assert.equal(progressText({ stage: 'stage', progress: { phase: 'stage', activity: 'copying', at: 12400, total: 22900 } }), 'Staging files: 12,400 of 22,900');
  assert.equal(progressText({ stage: 'target', progress: { phase: 'target', activity: 'writing the archive', at: 17938, total: 22186 } }), 'Writing the archive: 17,938 of 22,186');
  assert.equal(progressText({ stage: 'resolve', progress: { phase: 'resolve', activity: 'checking payloads', at: 40, total: null } }), 'Checking plugin payloads: 40 files');
  assert.equal(progressText({ stage: 'verify', progress: null }), 'Verifying the package…');
  assert.equal(progressText({ stage: null, progress: null }), null);
});

test('per-file output never pushes out the plan, warnings, measurements or the final error', () => {
  const plan = ['Station package of app 0.1.1: desktop + tracker + station', 'prerequisite mesh/runtime: included - 22606 files', 'pipeline: resolve', 'warning: plugins/a.dll: deprecated plugin name',
    'measurement: resolve completed in 112144 ms', 'closure: 22,900 files, 3,962,403,737 bytes to copy', 'stage: copying done: 22,900 files, 3,779 MB in 230 s', 'check prerequisites: done in 1.2 s', 'pipeline: target station'];
  for (const line of plan) assert.ok(keptJobLine(line), line);
  for (const line of ['[1/22186]   0.0%  0 MB  0 MB/s  ~0 s left  files/A', 'stage: copying [1/22,900]  0.0%  1 MB  1 MB/s  ~9 s left  a', 'files/A', '']) assert.equal(keptJobLine(line), false, line);
  const lines = [...plan];
  for (let i = 1; i <= 22186; i++) { lines.push(`[${i}/22186]  ${(100 * i / 22186).toFixed(1)}%  ${i} MB  14 MB/s  ~0 s left  files/${i}`); trimJobLines(lines, 2000); }
  lines.push('measurement: target completed in 410256 ms', 'FAILED: A package named "App.zip" already exists in builds/station'); trimJobLines(lines, 2000);
  assert.equal(lines.length, 2000);
  assert.deepEqual(lines.slice(0, plan.length), plan, 'the plan and every kept line stay, in order');
  assert.deepEqual(lines.slice(-3), ['[22186/22186]  100.0%  22186 MB  14 MB/s  ~0 s left  files/22186', 'measurement: target completed in 410256 ms', 'FAILED: A package named "App.zip" already exists in builds/station']);
  // Kept lines are bounded too: a quarter of the lines at most, the oldest going first.
  const flood = Array.from({ length: 3000 }, (_, i) => `warning: file-${i}: deprecated plugin name`);
  trimJobLines(flood, 2000);
  assert.equal(flood.length, 2000);
  assert.equal(flood.at(-1), 'warning: file-2999: deprecated plugin name');
});

test('a job keeps its pipeline stage, kept lines and current progress beyond its line limit, with throttled progress changes', async () => {
  const jobs = new JobRunner();
  const changes: Array<{ stage?: string | null; progress?: Job['progress'] }> = [];
  jobs.on('change', (job: Job) => changes.push({ stage: job.stage, progress: job.progress && { ...job.progress } }));
  const running = await jobs.wait(jobs.start('package', 'app', 'package', async ctx => {
    ctx.line('pipeline: resolve'); ctx.line('measurement: resolve completed in 5 ms'); ctx.line('pipeline: target station');
    for (let i = 1; i <= 3000; i++) ctx.line(`[${i}/3000]  ${(i / 30).toFixed(1)}%  ${i} MB  10 MB/s  ~1 s left  files/${i}`);
  }));
  assert.equal(running.stage, 'target');
  assert.deepEqual(running.progress, { phase: 'target', activity: 'writing the archive', at: 3000, total: 3000 });
  assert.equal(running.lines.length, MAX_LINES);
  assert.ok(running.lines.includes('measurement: resolve completed in 5 ms') && running.lines.includes('pipeline: resolve'), 'kept lines stay past the limit');
  assert.deepEqual(jobLineProgress(running.lines, running.stage), { at: 4, total: 4 }, 'the title keeps (4/4) although its stage line is far back');
  assert.equal(jobLineProgress(running.lines), null, 'the last 20 lines alone no longer hold the stage');
  assert.equal(rebuildPresentation({ ...running, kind: 'host-rebuild', state: 'running' } as any).progress?.at, 4);
  const progressChanges = changes.filter(change => change.progress);
  assert.ok(progressChanges.length <= 3, `progress changes are throttled: ${progressChanges.length}`);
  assert.equal(progressChanges.at(-1)?.progress?.at, 3000, 'the last entry is sent at once');
  assert.ok(changes.some(change => change.stage === 'target' && change.progress === null), 'entering a stage is sent at once and clears progress');
});
