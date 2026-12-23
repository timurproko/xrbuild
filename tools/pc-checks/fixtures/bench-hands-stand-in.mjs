#!/usr/bin/env node
// A stand-in for the workspace's `pnpm bench:hands`, for pc-checks tests on a computer without cameras, a host build or
// a graphics card. It prints and writes what the real commands do, in the same shapes: the usage text, a recording
// folder with its manifest, and for `turn` one result file per run, the comparison file, the table and `saved <file>`.
// `record` refuses, as the real one does, when the tracker's bench exe is in neither place the real one looks.
// `--without-turn` before the command prints the usage of a workspace from before the turn command.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

let args = process.argv.slice(2);
const withoutTurn = args[0] === '--without-turn';
if (withoutTurn) args = args.slice(1);
const [command, ...rest] = args;
const { values: v } = parseArgs({ args: rest, strict: false, options: { seconds: { type: 'string' }, out: { type: 'string' }, recording: { type: 'string' }, engines: { type: 'string' }, tag: { type: 'string' }, 'app-dir': { type: 'string' }, host: { type: 'string' } } });

const USAGE = ['usage: pnpm bench:hands <command> [options]', '', '  record       --seconds 60 --out bench\\recordings\\rig-60s',
  ...(withoutTurn ? [] : ['  turn         --recording <dir> [--seconds 60] [--engines tensorrt,cuda] [--tag <name>] and the run options above']),
  '  compare      <result.json> <result.json>'];

// Readings per run, chosen so TensorRT gains beyond 5% at no page cost and CUDA gains too little.
const READINGS = {
  'tensorrt-off': { tracking: 41, page: 45.2 }, 'tensorrt-on': { tracking: 47.5, page: 45.0, turnWait: { passesWaited: 2802, timedOut: 31, meanMs: 4.2 }, followingShare: 0.92 },
  'cuda-off': { tracking: 38, page: 45.1 }, 'cuda-on': { tracking: 38.6, page: 44.9, turnWait: { passesWaited: 2290, timedOut: 64, meanMs: 5.8 }, followingShare: 0.88 },
};

// The places and order of findBenchExe in the workspace's tools/bench-hands/lib/record.mjs, which pnpm runs from the
// workspace root; the stand-in takes no --bench-exe, as pc-checks passes none.
function findBenchExe() {
  const candidates = [process.env.XRB_TRACKER_BENCH_EXE, path.join(process.cwd(), 'plugins', 'input-tracker', 'bin', 'input-tracker-bench.exe')].filter(Boolean);
  const found = candidates.find(c => fs.existsSync(c));
  if (!found) throw new Error('no input-tracker-bench.exe; build the tracker plugin in dev mode (plugins/input-tracker/DEVELOPMENT.md) and pass --bench-exe <path>');
  return found;
}

function turn() {
  if (!fs.existsSync(path.join(path.resolve(v.recording), 'manifest.json'))) throw new Error(`no recording at ${path.resolve(v.recording)}; run \`pnpm bench:hands record\` first`);
  const results = path.resolve('bench', 'results');
  fs.mkdirSync(results, { recursive: true });
  const day = new Date().toISOString().slice(0, 10);
  const entries = [];
  for (const inference of (v.engines ?? 'tensorrt,cuda').split(',')) {
    for (const turnWait of [false, true]) {
      const label = `turn-${inference}-wait-${turnWait ? 'on' : 'off'}${v.tag ? `-${v.tag}` : ''}`;
      console.log(`turn: ${label}`);
      const r = READINGS[`${inference}-${turnWait ? 'on' : 'off'}`];
      const notes = [`eye size 960x1080 (the 3D display should be at its 4K mode)`, inference === 'tensorrt' ? 'hand models ran on TensorRT' : 'hand models ran on CUDA'];
      const result = { schema: 1, label, kind: 'app', inference, settings: { recording: path.basename(v.recording), syncRender: true, turnWait },
        metrics: { trackingHz: { min: r.tracking - 6, p5: r.tracking - 3, p50: r.tracking }, pageFps: { p5: r.page - 1, p50: r.page }, turnWait: r.turnWait ?? null, followingShare: r.followingShare ?? 0.9 }, notes };
      const stem = `${day}-${label}`;
      fs.writeFileSync(path.join(results, `${stem}.json`), JSON.stringify(result, null, 2));
      fs.writeFileSync(path.join(results, `${stem}.md`), `# Hand-load benchmark: ${label}\n\n| Measure | Value |\n|---|---|\n| Tracking fps per second (min, p5, p50) | min ${r.tracking - 6}, p5 ${r.tracking - 3}, p50 ${r.tracking} |\n\n## Notes\n\n${notes.map(n => `- ${n}`).join('\n')}\n`);
      entries.push({ inference, turnWait, label, resultFile: `${stem}.json` });
    }
  }
  const file = path.join(results, `turn-${day}${v.tag ? `-${v.tag}` : ''}.json`);
  fs.writeFileSync(file, JSON.stringify({ entries }, null, 2));
  console.log([
    '| Engine | Tracking fps, wait off | Tracking fps, wait on | Page fps, wait off | Page fps, wait on | Passes that waited (timed out) | Host following share, wait on | Wait helps |',
    '|---|---|---|---|---|---|---|---|',
    '| tensorrt | 41.0 | 47.5 | 45.2 | 45.0 | 2802 (31) | 92% | yes |',
    '| cuda | 38.0 | 38.6 | 45.1 | 44.9 | 2290 (64) | 88% | no: tracking does not rise beyond 5% (0.6 fps), page fps -0.2 |',
  ].join('\n'));
  console.log(`saved ${file}`);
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
  } else if (command === 'turn' && !withoutTurn) turn();
  else { console.log(USAGE.join('\n')); process.exitCode = command ? 2 : 0; }
} catch (error) { console.error(error.message); process.exitCode = 1; }
