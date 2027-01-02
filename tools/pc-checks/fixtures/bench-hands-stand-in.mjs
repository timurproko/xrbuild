#!/usr/bin/env node
// A stand-in for the workspace's `pnpm bench:hands`, for pc-checks tests on a computer without cameras, a host build or
// a graphics card. It prints and writes what the real commands do, in the same shapes: the usage text, a recording
// folder with its manifest, for `turn` and `fresh` one result file per run, the comparison file, the table and
// `saved <file>`, and for `sweep --latency-variants` the result files, the sweep file, the table and `wrote <file>`.
// Flags before the command leave out what an older workspace lacks: `--without-turn`, `--without-fresh`,
// `--without-sweep` and `--without-latency` (a sweep from before its --latency-variants option); `--fail-fresh` makes
// `fresh` stop with an error after its first run, and `--unreadable-sweep` leaves `sweep`'s file cut off, as a sweep stopped
// while writing it would.
// `record` refuses, as the real one does, when the tracker's bench exe is in neither place the real one looks.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

let args = process.argv.slice(2);
const flags = new Set();
while (args[0]?.startsWith('--without-') || ['--fail-fresh', '--unreadable-sweep'].includes(args[0])) flags.add(args.shift());
const [command, ...rest] = args;
const { values: v, positionals } = parseArgs({ args: rest, strict: false, allowPositionals: true, options: { seconds: { type: 'string' }, out: { type: 'string' }, recording: { type: 'string' }, engines: { type: 'string' }, tag: { type: 'string' }, inference: { type: 'string' }, 'latency-variants': { type: 'boolean' }, 'app-dir': { type: 'string' }, host: { type: 'string' }, wait: { type: 'string' }, variants: { type: 'string' }, 'tracking-fps-list': { type: 'string' }, 'timeout-seconds': { type: 'string' } } });

const USAGE = ['usage: pnpm bench:hands <command> [options]', '', '  record       --seconds 60 --out bench\\recordings\\rig-60s',
  ...(flags.has('--without-turn') ? [] : ['  turn         --recording <dir> [--seconds 60] [--engines tensorrt,cuda] [--tag <name>] and the run options above', '               one side alone: --wait on|off [--timeout-seconds <n>]', '  turn-report  <case.json> <case.json>']),
  ...(flags.has('--without-fresh') ? [] : ['  fresh        --recording <dir> [--seconds 60] [--engines tensorrt,cuda] [--tag <name>] and the run options above']),
  ...(flags.has('--without-sweep') ? [] : [`  sweep        the run options above, plus [--tracking-fps-list 28,50] [--with-profiling-off]${flags.has('--without-latency') ? '' : ' [--latency-variants]'} [--tag <name>]`, '               [--variants raw,baseline,...] [--timeout-seconds <n>]', '  sweep-report <case.json>...']),
  '  compare      <result.json> <result.json>'];

// Readings per run, chosen so TensorRT gains beyond 5% at no page cost and CUDA gains too little.
const READINGS = {
  'tensorrt-off': { tracking: 41, page: 45.2 }, 'tensorrt-on': { tracking: 47.5, page: 45.0, turnWait: { passesWaited: 2802, timedOut: 31, meanMs: 4.2 }, followingShare: 0.92 },
  'cuda-off': { tracking: 38, page: 45.1 }, 'cuda-on': { tracking: 38.6, page: 44.9, turnWait: { passesWaited: 2290, timedOut: 64, meanMs: 5.8 }, followingShare: 0.88 },
};
// Pose age at publish (median, 95th percentile) per run: fresher frames help on TensorRT and not on CUDA.
const AGES = { 'tensorrt-off': [31.2, 58.0], 'tensorrt-on': [24.6, 49.1], 'cuda-off': [40.1, 71.3], 'cuda-on': [39.8, 70.9] };

const resultsFolder = () => { const dir = path.resolve('bench', 'results'); fs.mkdirSync(dir, { recursive: true }); return dir; };
const today = () => new Date().toISOString().slice(0, 10);
const engineNote = inference => (inference === 'tensorrt' ? 'hand models ran on TensorRT' : 'hand models ran on CUDA');

function writeResult(results, label, result, body) {
  const stem = `${today()}-${label}`;
  fs.writeFileSync(path.join(results, `${stem}.json`), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(results, `${stem}.md`), `# Hand-load benchmark: ${label}\n\n${body}\n\n## Notes\n\n${result.notes.map(n => `- ${n}`).join('\n')}\n`);
  return `${stem}.json`;
}

function needRecording() {
  if (!fs.existsSync(path.join(path.resolve(v.recording), 'manifest.json'))) throw new Error(`no recording at ${path.resolve(v.recording)}; run \`pnpm bench:hands record\` first`);
}

// The places and order of findBenchExe in the workspace's tools/bench-hands/lib/record.mjs, which pnpm runs from the
// workspace root; the stand-in takes no --bench-exe, as pc-checks passes none.
function findBenchExe() {
  const candidates = [process.env.XRB_TRACKER_BENCH_EXE, path.join(process.cwd(), 'plugins', 'input-tracker', 'bin', 'input-tracker-bench.exe')].filter(Boolean);
  const found = candidates.find(c => fs.existsSync(c));
  if (!found) throw new Error('no input-tracker-bench.exe; build the tracker plugin in dev mode (plugins/input-tracker/DEVELOPMENT.md) and pass --bench-exe <path>');
  return found;
}

function turn() {
  needRecording();
  if (Number(v['timeout-seconds']) < Number(v.seconds)) { console.log('no verdict: the run does not fit in the time budget that is left'); process.exitCode = 3; return; }
  const results = resultsFolder();
  const entries = [];
  for (const inference of (v.inference ?? v.engines ?? 'tensorrt,cuda').split(',')) {
    for (const turnWait of v.wait ? [v.wait === 'on'] : [false, true]) {
      const label = `turn-${inference}-wait-${turnWait ? 'on' : 'off'}${v.tag ? `-${v.tag}` : ''}`;
      console.log(`turn: ${label}`);
      const r = READINGS[`${inference}-${turnWait ? 'on' : 'off'}`];
      const notes = [`eye size 960x1080 (the 3D display should be at its 4K mode)`, engineNote(inference)];
      const result = { schema: 1, label, kind: 'app', inference, seconds: Number(v.seconds ?? 60), settings: { recording: path.basename(v.recording), syncRender: true, turnWait },
        metrics: { trackingHz: { min: r.tracking - 6, p5: r.tracking - 3, p50: r.tracking }, pageFps: { p5: r.page - 1, p50: r.page }, turnWait: r.turnWait ?? null, followingShare: r.followingShare ?? 0.9 }, notes };
      const resultFile = writeResult(results, label, result, `| Measure | Value |\n|---|---|\n| Tracking fps per second (min, p5, p50) | min ${r.tracking - 6}, p5 ${r.tracking - 3}, p50 ${r.tracking} |`);
      entries.push({ inference, turnWait, label, resultFile });
    }
  }
  const file = path.join(results, `turn-${today()}${v.tag ? `-${v.tag}` : ''}.json`);
  const caseInfo = { status: 'complete', inference: v.inference, recording: path.basename(v.recording), seconds: Number(v.seconds ?? 60) };
  fs.writeFileSync(file, JSON.stringify(v.wait ? { ...caseInfo, entries } : { entries }, null, 2));
  console.log('saved ' + file);
}

function turnReport() {
  const cases = positionals.map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
  const [off, on] = cases;
  if (cases.length !== 2 || off.inference !== on.inference || off.seconds !== on.seconds || off.entries[0].turnWait || !on.entries[0].turnWait) {
    console.log('no verdict: the cases do not match'); process.exitCode = 3; return;
  }
  console.log([
    '| Engine | Tracking fps, wait off | Tracking fps, wait on | Page fps, wait off | Page fps, wait on | Passes that waited (timed out) | Host following share, wait on | Wait helps |',
    '|---|---|---|---|---|---|---|---|',
    off.inference === 'tensorrt' ? '| tensorrt | 41.0 | 47.5 | 45.2 | 45.0 | 2802 (31) | 92% | yes |'
      : '| cuda | 38.0 | 38.6 | 45.1 | 44.9 | 2290 (64) | 88% | no: tracking does not rise beyond 5% (0.6 fps), page fps -0.2 |',
  ].join('\n'));
}

function fresh() {
  needRecording();
  const results = resultsFolder();
  const entries = [];
  for (const inference of (v.engines ?? 'tensorrt,cuda').split(',')) {
    for (const freshFrames of [false, true]) {
      const label = `fresh-${inference}-frames-${freshFrames ? 'on' : 'off'}${v.tag ? `-${v.tag}` : ''}`;
      console.log(`fresh: ${label}`);
      if (flags.has('--fail-fresh') && entries.length) throw new Error('the host stopped before the fresh frames run finished');
      const key = `${inference}-${freshFrames ? 'on' : 'off'}`;
      const [p50, p95] = AGES[key];
      const result = { schema: 1, label, kind: 'app', inference, settings: { recording: path.basename(v.recording), syncRender: true, freshFrames },
        metrics: { trackingHz: { p50: READINGS[key].tracking }, poseAgeMs: { p50, p95 }, freshWait: freshFrames ? { passesWaited: 1800 } : null }, notes: [engineNote(inference)] };
      const resultFile = writeResult(results, label, result, `| Measure | Value |\n|---|---|\n| Pose age at publish ms (p50, p95) | ${p50}, ${p95} |`);
      entries.push({ inference, freshFrames, label, resultFile });
    }
  }
  const file = path.join(results, `fresh-${today()}${v.tag ? `-${v.tag}` : ''}.json`);
  fs.writeFileSync(file, JSON.stringify({ entries }, null, 2));
  const rows = {
    tensorrt: '| tensorrt | 31.2 / 58.0 | 24.6 / 49.1 | 41.0 | 47.5 | 1800 | yes |',
    cuda: '| cuda | 40.1 / 71.3 | 39.8 / 70.9 | 38.0 | 38.6 | 1800 | no: age falls 0.3 / 0.4 ms, tracking 0.6 fps |',
  };
  console.log([
    '| Engine | Pose age p50 / p95 ms, off | Pose age p50 / p95 ms, on | Tracking fps, off | Tracking fps, on | Passes that waited | Setting helps |',
    '|---|---|---|---|---|---|---|',
    ...(v.engines ?? 'tensorrt,cuda').split(',').map(engine => rows[engine]),
  ].join('\n'));
  console.log(`saved ${file}`);
}

// Drops, gaps, lag and jitter per configuration at 28 fps, then 50: TensorRT's search every 10th pass and its lighter
// filter ship at both rates, the depth box at neither; CUDA's variants ship at none.
const SWEEP = {
  tensorrt: { baseline: ['14 (12)', '202 / 640', '41', '1.20', 'shipped'], 'search-every-10': ['5 (3)', '180 / 330', '40', '1.21', 'yes: drops fall from 14 to 5'],
    'depth-box-0.5': ['14 (12)', '202 / 640', '41', '1.20', 'no: drops 14, lag 41 ms'], 'filter-1.5-40-3': ['14 (12)', '202 / 640', '33', '1.24', 'yes: lag falls 8 ms'],
    'filter-pass-through': ['14 (12)', '202 / 640', '20', '1.60', 'no: jitter rises 33%'], combined: ['5 (3)', '180 / 330', '32', '1.25', 'yes: drops fall from 14 to 5'] },
  cuda: { baseline: ['44 (42)', '202 / 640', '48', '1.30', 'shipped'], 'search-every-10': ['40 (38)', '200 / 600', '47', '1.30', 'no: drops 40 of 44, lag 47 ms'],
    'depth-box-0.5': ['44 (42)', '202 / 640', '48', '1.30', 'no: drops 44, lag 48 ms'], 'filter-1.5-40-3': ['44 (42)', '202 / 640', '47', '1.31', 'no: lag falls 1 ms'],
    'filter-pass-through': ['44 (42)', '202 / 640', '30', '1.80', 'no: jitter rises 38%'], combined: ['40 (38)', '200 / 600', '46', '1.31', 'no: lag falls 2 ms'] },
};

function sweep() {
  needRecording();
  const results = resultsFolder();
  const inference = v.inference ?? 'cuda';
  const entries = [];
  for (const rate of (v['tracking-fps-list'] ?? '28,50').split(',').map(Number)) {
    for (const name of ['raw', ...Object.keys(SWEEP[inference])]) {
      if (v.variants && !v.variants.split(',').includes(name)) continue;
      const label = `sweep-${inference}-${rate}fps-${name}${v.tag ? `-${v.tag}` : ''}`;
      console.log(`sweep: ${label}`);
      const result = { schema: 1, label, kind: 'app', inference, settings: { recording: path.basename(v.recording), trackingFps: rate }, metrics: { trackingHz: { p50: rate } }, notes: [engineNote(inference)] };
      entries.push({ name, trackingFps: rate, label, resultFile: writeResult(results, label, result, `| Measure | Value |\n|---|---|\n| Tracking fps | ${rate} |`) });
    }
  }
  const file = path.join(results, `sweep-${today()}${v.tag ? `-${v.tag}` : ''}.json`);
  const json = JSON.stringify({ status: 'complete', inference, recording: path.basename(v.recording), entries }, null, 2);
  fs.writeFileSync(file, flags.has('--unreadable-sweep') ? json.slice(0, json.length >> 1) : json);
  console.log('saved ' + file);
}

function sweepReport() {
  const cases = positionals.map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
  const inference = v.engines;
  if (cases.length !== 14 || cases.some(c => c.inference !== inference || c.entries.length !== 1)) {
    console.log('no verdict: missing sweep cases'); process.exitCode = 3; return;
  }
  const values = { raw: ['0 (0)', 'n/a / n/a', '0', '0.90', 'reference'], ...SWEEP[inference] };
  const rows = cases.flatMap(c => c.entries.map(({ name, trackingFps: rate }) => {
    const [drops, gap, lag, jitter, ship] = values[name];
    return `| ${rate} | ${name} | ${rate}.0 | 20.0 / 62.0 | 22% | ${drops} | ${gap} | 36 / 120 | 1.5 (3 of 200) | ${lag} (${lag}) | ${jitter} (${jitter}) | ${ship} |`;
  }));
  const reproduction = ['28', '50'].map(rate => `${rate} fps: the shipped settings reproduce the drops: ${SWEEP[inference].baseline[0].split(' ')[0]} drops, ${SWEEP[inference].baseline[0].match(/\((\d+)\)/)[1]} after a pass of 50 ms or more.`).join('\n');
  const table = ['| Tracking fps (set) | Configuration | Tracking fps (measured) | Pass ms p50 / p95 | Finder passes | Hand drops (after a pass of 50 ms or more) | Gap a drop leaves ms, median / longest | Gap between poses ms, mean / p95 | Lost per 100 fast sets | Lag ms, page filter (raw) | Jitter at rest mm, page filter (raw) | Ship |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|', ...rows].join('\n');
  console.log(`${reproduction}

${table}`);
}

try {
  if (command === 'record') {
    findBenchExe();
    const out = path.resolve(v.out);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ cameras: [{ serial: 'A1', file: 'A1.frames' }], seconds: Number(v.seconds) }));
    fs.writeFileSync(path.join(out, 'A1.frames'), Buffer.alloc(4096));
    console.log(JSON.stringify({ cameras: 1, frames: 60 }));
    console.log(`recorded to ${out}; recordings hold camera images and stay local`);
  } else if (command === 'turn' && !flags.has('--without-turn')) turn();
  else if (command === 'turn-report') turnReport();
  else if (command === 'sweep-report') sweepReport();
  else if (command === 'fresh' && !flags.has('--without-fresh')) fresh();
  else if (command === 'sweep' && !flags.has('--without-sweep')) sweep();
  else { console.log(USAGE.join('\n')); process.exitCode = command ? 2 : 0; }
} catch (error) { console.error(error.message); process.exitCode = 1; }
