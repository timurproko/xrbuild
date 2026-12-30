import assert from 'node:assert/strict';
import { test } from 'node:test';
import { progressReport, timedCheck } from '../src/progress-report.ts';
import { JobRunner, MAX_LINES, type Job } from '../src/jobs.ts';
import { activityText, failureSummary, appendJobLine, displayJobLine, displayJobLines, keptJobLine, lineProgress, pipelineStage, progressText, stageProgress, trimJobLines } from '../ui/shared/models/job-lines.ts';
import { jobLineProgress, rebuildPresentation } from '../ui/features/console/rebuild-dialog.ts';

const MB = 1024 * 1024;

test('progress lines follow the packaging line: count of total, whole percent, MB, MB/s, time left, item; one line per whole percent', () => {
  let clock = 0;
  const lines: string[] = [];
  const report = progressReport({ log: line => lines.push(line), phase: 'stage', activity: 'copying', files: 22900, bytes: 22900 * MB, now: () => clock });
  for (let i = 1; i <= 22900; i++) { clock += 10; report.add(MB, `runtime/file-${i}.bin`); }
  report.finish();
  assert.equal(lines[0], 'stage: copying [1/22,900]         0%       1 MB    100 MB/s     ~229 s left  runtime/file-1.bin', 'the first file is reported at once');
  assert.equal(lines[1], 'stage: copying [229/22,900]       1%     229 MB    100 MB/s     ~227 s left  runtime/file-229.bin', 'then when the whole percent goes up');
  const progress = lines.slice(0, -1);
  assert.equal(progress.length, 101, 'the first line and one line for each whole percent, 1 to 100');
  assert.deepEqual(progress.map(line => Number(/  (\d+)%  /.exec(line)![1])), Array.from({ length: 101 }, (_, i) => i), 'each whole percent once, in order');
  assert.ok(progress.every(line => !line.includes('\n') && /^stage: copying \[[\d,]+\/22,900\] +\d+%  +[\d,]+ MB  +[\d,]+ MB\/s  +~[\d,]+ s left  runtime\/file-\d+\.bin$/.test(line)), 'one line each, an integer percent, same fields and order');
  assert.equal(progress.at(-1), 'stage: copying [22,900/22,900]  100%  22,900 MB    100 MB/s       ~0 s left  runtime/file-22900.bin');
  assert.equal(lines.at(-1), 'stage: copying done: 22,900 files, 22,900 MB in 229 s');
  report.add(MB, 'late'); report.finish();
  assert.equal(lines.at(-1), 'stage: copying done: 22,900 files, 22,900 MB in 229 s', 'nothing after the closing line');

  // The percent counts bytes: a few large files that each move it by several percent write one line each, however fast.
  clock = 0; lines.length = 0;
  const big = progressReport({ log: line => lines.push(line), phase: 'resolve', activity: 'checking payloads', files: 44, bytes: 44 * 50 * MB, now: () => clock });
  for (let i = 1; i <= 44; i++) { clock += 1; big.add(50 * MB, `payload-${i}`); }
  assert.equal(lines.length, 44, 'each file raised the whole percent');
  assert.deepEqual(lines.slice(0, 3).map(line => /  (\d+)%  /.exec(line)![1]), ['2', '4', '6']);
  // Many small files that stay under one percent of the bytes still write their current item after each quiet period.
  clock = 0; lines.length = 0;
  const slow = progressReport({ log: line => lines.push(line), phase: 'verify', activity: 'scanning', files: 30000, bytes: 30000 * MB + 1e12, now: () => clock });
  for (let i = 1; i <= 300; i++) { clock += 100; slow.add(MB, `f-${i}`); }
  assert.deepEqual(lines.map(line => /\[([\d,]+)\//.exec(line)![1]), ['1', '101', '201'], 'the first item, then one every 10 s while under 1 %');
  assert.ok(lines.every(line => /  0%  /.test(line)));
  // The quiet period is the reporter's interval: a shorter one writes more often.
  clock = 0; lines.length = 0;
  const quick = progressReport({ log: line => lines.push(line), phase: 'verify', activity: 'scanning', files: 30000, bytes: 30000 * MB + 1e12, intervalMs: 2000, now: () => clock });
  for (let i = 1; i <= 50; i++) { clock += 100; quick.add(MB, `f-${i}`); }
  assert.deepEqual(lines.map(line => /\[([\d,]+)\//.exec(line)![1]), ['1', '21', '41']);
  // With only a files total the percent counts files.
  clock = 0; lines.length = 0;
  const counted = progressReport({ log: line => lines.push(line), phase: 'verify', activity: 'fingerprinting', files: 400, now: () => clock });
  for (let i = 1; i <= 400; i++) counted.add(0, `f-${i}`);
  assert.equal(lines.length, 101);
  assert.equal(lines[1], 'verify: fingerprinting [4/400]      1%       0 MB      0 MB/s       ~0 s left  f-4');

  // Without totals there is no percent: the count, MB and MB/s, at most every 10 s.
  clock = 0; lines.length = 0;
  const open = progressReport({ log: line => lines.push(line), phase: 'resolve', activity: 'checking payloads', now: () => clock });
  clock = 1000; open.add(3 * MB, 'tools/run.exe');
  for (let i = 2; i <= 30; i++) { clock += 1000; open.add(MB, `tools/${i}.dll`); }
  clock += 1000; open.finish();
  assert.deepEqual(lines, [
    'resolve: checking payloads [1]             3 MB      3 MB/s  tools/run.exe',
    'resolve: checking payloads [11]           13 MB      1 MB/s  tools/11.dll',
    'resolve: checking payloads [21]           23 MB      1 MB/s  tools/21.dll',
    'resolve: checking payloads done: 30 files, 32 MB in 31 s',
  ]);
});

test('progress lines keep fixed columns: the counter left-aligned, every number right-aligned, the item always at one column', () => {
  const MB_ = 1024 * 1024;
  // Counters 1, 87 and 13,400 of 22,626, with 0 to 3,299 MB done of 3,299 MB: every column starts at the same offset.
  const at = (wanted: number[], files: number, bytes: number, sizes: (i: number) => number) => {
    let clock = 0;
    const lines: string[] = [];
    const report = progressReport({ log: line => lines.push(line), phase: 'stage', activity: 'copying', files, bytes, intervalMs: 0, now: () => clock });
    for (let i = 1; i <= Math.max(...wanted); i++) { clock += 1; report.add(sizes(i), `runtime/file-${i}.bin`); }
    return wanted.map(i => lines.find(line => line.includes(`[${i.toLocaleString('en-US')}/`) && line.endsWith(`file-${i}.bin`))!);
  };
  const total = 3299 * MB_, files = 22626;
  const lines = at([1, 87, 13400, 22626], files, total, i => i === 1 ? 0 : i === files ? total - 3298 * MB_ : i <= 3299 ? MB_ : 0);
  assert.ok(lines.every(Boolean), JSON.stringify(lines));
  const columns = (line: string) => {
    const counter = line.indexOf('['), percent = line.search(/\d+%/), mb = line.indexOf(' MB '), rate = line.indexOf(' MB/s'), left = line.indexOf(' s left'), item = line.indexOf('runtime/');
    return { counter, percentEnd: line.indexOf('%') + 1, mbEnd: mb, rateEnd: rate, leftEnd: left, item, percentStart: percent };
  };
  const shapes = lines.map(columns);
  for (const key of ['counter', 'percentEnd', 'mbEnd', 'rateEnd', 'leftEnd', 'item'] as const)
    assert.equal(new Set(shapes.map(s => s[key])).size, 1, `${key} lines up: ${lines.join(' | ')}`);
  assert.match(lines[0], /^stage: copying \[1\/22,626\] {9}0% {6}0 MB {6}0 MB\/s/, 'the counter left-aligned with a tight bracket, padded after it to [22,626/22,626]');
  assert.match(lines[3], /\[22,626\/22,626\]  100%  3,299 MB/, 'the widest values fill their columns');
  // A pass without totals lines up too: `[1]  0 MB  0 MB/s  boot.py`.
  let clock = 0;
  const open: string[] = [];
  const counts = progressReport({ log: line => open.push(line), phase: 'resolve', activity: 'checking payloads', intervalMs: 0, now: () => clock });
  for (let i = 1; i <= 1200; i++) { clock += 1; counts.add(i === 1 ? 0 : MB_ * 3, i === 1 ? 'boot.py' : `lib/${i}.py`); }
  const picked = [open[0], open[86], open[1199]];
  assert.equal(new Set(picked.map(line => line.indexOf(' MB '))).size, 1, picked.join(' | '));
  assert.equal(new Set(picked.map(line => line.indexOf(' MB/s'))).size, 1);
  assert.equal(new Set(picked.map(line => line.search(/(?:boot|lib\/)/))).size, 1);
  assert.match(picked[0], /^resolve: checking payloads \[1\] +0 MB +0 MB\/s  boot\.py$/);
  // The page still reads them: the dialog subtitle and its log lines.
  for (const [line, i] of [[lines[0], 1], [lines[1], 87], [lines[2], 13400]] as const) {
    assert.deepEqual(lineProgress(line), { phase: 'stage', activity: 'copying', at: i, total: 22626 });
    assert.equal(progressText({ progress: lineProgress(line) }), `Staging files: ${i.toLocaleString('en-US')} of 22,626`);
    assert.equal(displayJobLine(line), line.slice('stage: copying '.length), 'the dialog log keeps the columns');
  }
  assert.deepEqual(lineProgress(picked[0]), { phase: 'resolve', activity: 'checking payloads', at: 1, total: null });
  // A packager line in the same format (thousands separators, padding after the bracket) is read as an archive entry.
  assert.deepEqual(lineProgress('[87/8,618]         1%  1,969 MB    676 MB/s     ~286 s left  runtime/a.pyd', 'target'), { phase: 'target', activity: 'writing the archive', at: 87, total: 8618 });
  assert.deepEqual(lineProgress('  [  18/8087]   0%       4 MB     1 MB/s  ~ 90 s left  x', 'target'), { phase: 'target', activity: 'writing the archive', at: 18, total: 8087 });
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
    // Each entry followed by other output: nothing collapses, so the job runs past its line limit.
    for (let i = 1; i <= 3000; i++) { ctx.line(`[${i}/3000]  ${(i / 30).toFixed(1)}%  ${i} MB  10 MB/s  ~1 s left  files/${i}`); ctx.line(`  deflated files/${i}`); }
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

test('a packager that prints one line per archive entry keeps only the latest entry of each whole percent, without blank lines', () => {
  const plan = ['Station package of app 0.1.1: desktop + tracker + station', 'pipeline: resolve', 'warning: plugins/a.dll: deprecated plugin name', 'measurement: resolve completed in 112144 ms'];
  const entry = (i: number) => `[${i}/22186]  ${(100 * i / 22186).toFixed(1)}%  ${i} MB  14 MB/s  ~0 s left  files/${i}`;
  const lines: string[] = [];
  let stage: string | null = null;
  const add = (text: string) => { stage = pipelineStage(text) ?? stage; appendJobLine(lines, text, stage); };
  for (const line of plan) add(line);
  // Outside the target stage a bracketed count is ordinary output and is kept as it came.
  add('[1/3] compiling'); add(''); add('[2/3] compiling');
  add('pipeline: target station');
  for (let i = 1; i <= 22186; i++) {
    add(entry(i)); add('');
    if (i === 11000) add('zip: switching to Zip64');
  }
  add('measurement: target completed in 410256 ms');
  const entries = lines.filter(line => /^\[\d+\/22186\]/.test(line));
  assert.ok(entries.length >= 100 && entries.length <= 103, `${entries.length} entries kept for 22,186`);
  const percents = entries.map(line => Math.floor(Number(/^\[(\d+)\//.exec(line)![1]) * 100 / 22186));
  // One entry per whole percent; the percent the Zip64 line interrupts keeps its entry before and its latest after.
  assert.deepEqual(percents, [...Array.from({ length: 50 }, (_, i) => i), ...Array.from({ length: 52 }, (_, i) => i + 49)].filter(p => p > 0 || percents[0] === 0));
  assert.equal(entries[0], entry(221), 'the latest entry of the first percent');
  assert.equal(entries.at(-1), entry(22186), 'the final entry is kept');
  assert.equal(lines.at(-1), 'measurement: target completed in 410256 ms');
  assert.ok(lines.includes('zip: switching to Zip64'), 'a line between entries is kept where it came');
  const zip = lines.indexOf('zip: switching to Zip64');
  assert.equal(lines[zip - 1], entry(11000), 'the entry before it is not replaced by later ones');
  assert.deepEqual(lines.slice(0, plan.length), plan, 'the plan and other important lines stay');
  assert.deepEqual(lines.slice(plan.length, plan.length + 3), ['[1/3] compiling', '', '[2/3] compiling'], 'other stages are untouched');
  assert.equal(lines.filter(line => line === '').length, 1, 'only the blank line outside the target stage is kept');
  assert.ok(lines.every(line => line === '' || !line.startsWith('[') || line === '[1/3] compiling' || line === '[2/3] compiling' || entries.includes(line)));
  // The kept line is the packager's own text, unchanged.
  assert.ok(entries.every(line => /^\[\d+\/22186\]  \d+\.\d%  /.test(line)));
});

test('a plugin setup byte count is one line per step: another step or any other line keeps its own', () => {
  const lines: string[] = [];
  for (const text of ['download: 0.1 MB of 2.0 MB (5%)', 'download: 2.0 MB of 2.0 MB (100%)', 'packages: 0.0 MB of 330.5 MB (0%)', 'packages: 7.4 MB of 330.5 MB (2%)',
    'warning: pip cache is cold', 'packages: 16.2 MB of 330.5 MB (4%)', 'self-check: 1 of 2 (50%) · numpy', 'self-check: 2 of 2 (100%) · torch', 'download: 0.5 MB of 1.0 MB (50%)'])
    appendJobLine(lines, text);
  assert.deepEqual(lines, ['download: 2.0 MB of 2.0 MB (100%)', 'packages: 7.4 MB of 330.5 MB (2%)', 'warning: pip cache is cold', 'packages: 16.2 MB of 330.5 MB (4%)',
    'self-check: 1 of 2 (50%) · numpy', 'self-check: 2 of 2 (100%) · torch', 'download: 0.5 MB of 1.0 MB (50%)']);
});

test('a job collapses the per-entry archive lines it keeps while its subtitle still counts every entry', async () => {
  const jobs = new JobRunner();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const job = jobs.start('package', 'demo', 'package', async ctx => {
    ctx.line('pipeline: target station');
    for (let i = 1; i <= 22186; i++) { ctx.line(`[${i}/22186]  ${(100 * i / 22186).toFixed(1)}%  ${i} MB  14 MB/s  ~0 s left  files/${i}`); ctx.line(''); }
    await hold;
  });
  for (let i = 0; i < 100 && job.lines.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(job.stage, 'target');
  assert.deepEqual(job.progress, { phase: 'target', activity: 'writing the archive', at: 22186, total: 22186 }, 'progress reads every line');
  assert.equal(progressText(job), 'Writing the archive: 22,186 of 22,186');
  assert.ok(job.lines.length >= 101 && job.lines.length <= 103, `${job.lines.length} lines kept`);
  assert.equal(job.lines[0], 'pipeline: target station');
  assert.match(job.lines.at(-1)!, /^\[22186\/22186\]  100\.0%/);
  release(); await jobs.wait(job);
});

test('a packager entry is kept after a quiet period although its percent has not moved', () => {
  const entry = (i: number) => `[${i}/22186]  ${(100 * i / 22186).toFixed(1)}%  ${i} MB  1 MB/s  ~0 s left  files/${i}`;
  const lines: string[] = ['pipeline: target station'];
  let clock = 0;
  // Large files: 4 s per entry, so the first percent (entries 1 to 221) takes far longer than the quiet period.
  for (let i = 1; i <= 10; i++) { clock += 4000; appendJobLine(lines, entry(i), 'target', 2000, clock); appendJobLine(lines, '', 'target', 2000, clock); }
  assert.deepEqual(lines.slice(1).map(line => Number(/^\[(\d+)\//.exec(line)![1])), [3, 6, 9, 10],
    'the entry before each 10 s gap stays, then collapsing continues with the latest');
  // The quiet period can be set: with 2 s every entry 4 s apart is kept.
  const quick: string[] = []; clock = 0;
  for (let i = 1; i <= 4; i++) { clock += 4000; appendJobLine(quick, entry(i), 'target', 2000, clock, 2000); }
  assert.deepEqual(quick.map(line => Number(/^\[(\d+)\//.exec(line)![1])), [1, 2, 3, 4]);
});

test('a job keeps a slow packager entry after its quiet period, by the runner clock', async () => {
  const jobs = new JobRunner();
  let clock = 0; jobs.now = () => clock; jobs.lineQuietMs = 10000;
  const job = await jobs.wait(jobs.start('package', 'demo', 'package', async ctx => {
    ctx.line('pipeline: target station');
    for (let i = 1; i <= 30; i++) { clock += 1000; ctx.line(`[${i}/22186]  0.0%  ${i} MB  1 MB/s  ~0 s left  files/${i}`); }
  }));
  assert.deepEqual(job.lines.filter(line => line.startsWith('[')).map(line => Number(/^\[(\d+)\//.exec(line)![1])), [10, 20, 30],
    'one kept every 10 s of the runner clock under one percent, ending with the latest');
});

test('the dialog log shows each piece once: one header per activity, its prefix-less progress lines and done summary under it', () => {
  const scan = 'verify: scanning [20,846/22,907]  91%  3,066 MB  24 MB/s  ~13 s left  runtime/a.dll';
  assert.equal(displayJobLine(scan), '[20,846/22,907]  91%  3,066 MB  24 MB/s  ~13 s left  runtime/a.dll');
  for (const kept of ['verify: scanning done: 22,907 files, 3,780 MB in 90 s', 'warning: a.dll: build-tool marker', 'FAILED runtime/b.dll', 'pipeline: verify', '[12/137]  4.0%  a'])
    assert.equal(displayJobLine(kept), kept, kept);
  const p = (phase: string, n: number) => `${phase} [${n}/2]  ${n * 50}%  0 MB  1 MB/s  ~1 s left  f${n}`;
  const lines = ['pipeline: stage', 'closure: 2 files, 10 bytes to copy', p('stage: copying', 1), p('stage: copying', 2), 'stage: copying done: 2 files, 0 MB in 1 s',
    'check prerequisites: done in 1.0 s',
    // Two activities at the same time: each keeps one header with its own lines under it.
    p('stage: checking copies', 1), p('stage: checking mesh runtime', 1), p('stage: checking copies', 2), p('stage: checking mesh runtime', 2),
    'stage: checking mesh runtime done: 2 files, 0 MB in 1 s', 'stage: checking copies done: 2 files, 0 MB in 1 s', 'measurement: stage completed in 9 ms',
    'pipeline: target station', '[1/137]  0.7%  a', '[2/137]  1.4%  b', 'warning: slow disk'];
  const shown = displayJobLines(lines);
  assert.deepEqual(shown, ['pipeline: stage', 'closure: 2 files, 10 bytes to copy',
    '', 'stage: copying', '[1/2]  50%  0 MB  1 MB/s  ~1 s left  f1', '[2/2]  100%  0 MB  1 MB/s  ~1 s left  f2', 'done: 2 files, 0 MB in 1 s',
    'check prerequisites: done in 1.0 s',
    '', 'stage: checking copies', '[1/2]  50%  0 MB  1 MB/s  ~1 s left  f1', '[2/2]  100%  0 MB  1 MB/s  ~1 s left  f2', 'done: 2 files, 0 MB in 1 s',
    '', 'stage: checking mesh runtime', '[1/2]  50%  0 MB  1 MB/s  ~1 s left  f1', '[2/2]  100%  0 MB  1 MB/s  ~1 s left  f2', 'done: 2 files, 0 MB in 1 s',
    'measurement: stage completed in 9 ms', 'pipeline: target station',
    '', 'target: writing the archive', '[1/137]  0.7%  a', '[2/137]  1.4%  b', 'warning: slow disk']);
  for (const header of ['stage: copying', 'stage: checking copies', 'stage: checking mesh runtime', 'target: writing the archive']) assert.equal(shown.filter(line => line === header).length, 1, header);
  // Nothing is lost: every stored line's information is shown, and the stored lines stay whole.
  assert.equal(shown.filter(line => line.trim() && !/^(?:stage|target): [a-z ]+$/.test(line)).length, lines.length);
  assert.equal(lines[2], 'stage: copying [1/2]  50%  0 MB  1 MB/s  ~1 s left  f1');
  // An activity that runs again after it was done starts a new block.
  assert.deepEqual(displayJobLines(['pipeline: target desktop-package', p('target: checking the staged tree', 2), 'target: checking the staged tree done: 2 files, 0 MB in 1 s', 'desktop folder: x', p('target: checking the staged tree', 2)]).filter(line => line === 'target: checking the staged tree').length, 2);
});

test('the dialog description names the activity running now as a plain sentence, its count only in the log, never the generic stage text', () => {
  const at = (stage: string, ...lines: string[]) => activityText({ stage, lines });
  assert.equal(at('resolve', 'pipeline: resolve'), 'Resolving the package inputs…');
  assert.equal(at('resolve', 'pipeline: resolve', 'resolve: checking payloads [7]  3 MB  3 MB/s  x'), 'Checking plugin payloads…');
  assert.equal(at('stage', 'pipeline: stage', 'stage: copying [12,400/22,900]  37%  1 MB  1 MB/s  ~48 s left  a', 'warning: noted'), 'Staging files…', 'other lines leave the activity');
  assert.equal(at('stage', 'pipeline: stage', 'stage: copying done: 1 files, 0 MB in 1 s', 'check prerequisites: done in 1.0 s'), 'Checking prerequisites and plugins…');
  assert.equal(at('stage', 'pipeline: stage', 'stage: checking copies done: 1 files, 0 MB in 1 s'), 'Summarizing the package contents…');
  assert.equal(at('verify', 'pipeline: verify', 'verify: scanning [21,991/22,907]  96%  1 MB  1 MB/s  ~1 s left  a'), 'Scanning the package…');
  assert.equal(at('verify', 'pipeline: verify source'), 'Verifying the source…');
  const target = ['pipeline: target desktop-package', 'target: checking the staged tree [10/22,907]  0%  1 MB  1 MB/s  ~1 s left  a'];
  assert.equal(at('target', ...target), 'Checking the staged tree…');
  const checked = [...target, 'target: checking the staged tree done: 22,907 files, 3,780 MB in 11 s'];
  assert.equal(at('target', ...checked), 'Preparing the package folder…', 'not the generic Building the package…');
  assert.equal(at('target', ...checked, 'desktop folder: C:/w/payload'), 'Writing the archive…');
  assert.equal(at('target', ...checked, 'desktop folder: C:/w/payload', '[12/137]  4.0%  a'), 'Writing the archive…');
  assert.equal(at('target', ...checked, 'desktop candidate: C:/w/App.zip'), 'Checking the staged tree…');
  const built = [...checked, 'desktop candidate: C:/w/App.zip', 'target: checking the staged tree done: 22,907 files, 3,780 MB in 11 s', 'measurement: target completed in 9 ms'];
  assert.equal(at('target', ...built), 'Checking the archive against the package…');
  assert.equal(at('target', ...built, 'target: checking the staged tree done: 22,907 files, 3,780 MB in 11 s'), 'Publishing the package…');
  assert.equal(at('target', ...built, 'installed payload: 1 files, 1 measured bytes; archive reconciled with closure SHA-256'), 'Finishing the package…');
  assert.equal(at('target', 'pipeline: target source'), 'Writing the source archive…');
  assert.equal(at('target', 'pipeline: target station'), 'Building the station package…');
  assert.equal(at(null as unknown as string, 'installing packages'), null, 'before the pipeline the dialog keeps its own text');
});

test('a failed job dialog shows the short summary of its failure, never raw exception text', () => {
  const cases: Array<[string, string]> = [
    ["could not create package archive: Exception calling \"CreateEntryFromFile\" with \"4\" argument(s): \"The process cannot access the file because it is being used by another process.\"", 'Could not create package archive'],
    ['version 0.1.3 is already packaged: delete that package first, or use 0.1.4?', 'Version 0.1.3 is already packaged'],
    ['Rebuild the host and selected providers before exporting native source', 'Rebuild the host and selected providers before exporting native source'],
    ['Error: could not read the lockfile: EACCES', 'Could not read the lockfile'],
    ['exit code 1', 'A command failed (exit code 1)'],
    ['Error: ENOENT: no such file or directory, open C:\\w\\x', 'fallback'],
    ['Pull: Incoming source changes would overwrite local work in a.txt; preserve or reconcile that file and retry Update.', 'Incoming source changes would overwrite local work in a.txt; preserve or reconcile that file and retry Update'],
    ["TypeError: Cannot read properties of undefined (reading 'x')", 'fallback'],
    ['runtime/a.dll: build-tool marker\nplugins/b.dll: absolute author path', 'fallback'],
    ['', 'fallback'],
  ];
  for (const [error, summary] of cases) assert.equal(failureSummary(error, 'fallback'), summary, error);
  assert.equal(failureSummary('x: y'), 'The job failed; the log below shows why.');
});
