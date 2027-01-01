// What the camera and hand tracker tests need built, or brought by Update, before they start: a built host, current hand
// tracker builds, the tracker's camera recorder, the workspace's bench:hands commands, a built Ascendis and the Smoothing
// skeleton layer. The checks and the panel's Prerequisites read them the same way.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SHAKE_VARIANTS, SMOOTHING } from './summaries.mjs';

export const BENCH_EXE = 'input-tracker-bench.exe';
export const benchExeFolder = workspace => path.join(workspace ?? '', 'plugins', 'input-tracker', 'bin');
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
export const hasBench = workspace => !!readJson(path.join(workspace ?? '', 'package.json'))?.scripts?.['bench:hands'];

/**
 * The hand tracker's camera recorder that `bench:hands record` runs, or null. The places and their order are those of
 * findBenchExe in the workspace's tools/bench-hands/lib/record.mjs, given no --bench-exe: the file XRB_TRACKER_BENCH_EXE
 * names (bench:hands inherits this process's environment), then the plugin's bin folder, where a development build of
 * the tracker copies it.
 */
export const findBenchExe = workspace => [process.env.XRB_TRACKER_BENCH_EXE, path.join(benchExeFolder(workspace), BENCH_EXE)].filter(Boolean).find(file => fs.existsSync(file)) ?? null;

/** Ascendis's build folder: the bench:hands replays show Ascendis. */
export const ascendisBuild = workspace => path.join(workspace ?? '', 'projects', 'apps', 'ascendis', 'dist');

// The panel lists each CMake project of a plugin: input-tracker and input-tracker/<part>.
export const trackerBuilds = host => (host.plugins ?? []).filter(p => String(p.dir ?? '').split('/')[0] === 'input-tracker');

/** Why the host or its hand tracker needs Rebuild, from the panel's GET /api/host; null when both builds are current. */
export function rebuildNeeded(host) {
  if (!host.exists) return `XR Build's host is not built${host.hostProblem ? ` (${host.hostProblem})` : ''}. Press Rebuild in the panel, then run this again.`;
  const stale = trackerBuilds(host).find(p => !p.built || p.outdated);
  if (stale) return `The hand tracker plugin needs Rebuild${stale.newestSource ? ` (${stale.newestSource} changed since it was built)` : stale.problem ? ` (${stale.problem})` : ''}. Press Rebuild in the panel, then run this again.`;
  return null;
}

/** The replay commands, and sweep's --latency-variants option, that the usage `pnpm bench:hands` prints names. */
export function benchCommands(lines) {
  const has = name => lines.some(line => new RegExp(`^\\s*${name}\\s`).test(line));
  return { turn: has('turn'), fresh: has('fresh'), sweep: has('sweep'), latencyVariants: lines.some(line => /^\s*sweep\s.*--latency-variants/.test(line)) };
}

/** What the workspace's `pnpm bench:hands` prints with no command, with its exit code: -1 when it did not start or end in time. */
export function readBenchUsage(workspace, timeoutMs = 60000) {
  return new Promise(resolve => {
    // cmd.exe finds corepack's .cmd shim, as the checks' own bench:hands runs do.
    execFile(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '"corepack pnpm bench:hands"'], { cwd: workspace, windowsHide: true, windowsVerbatimArguments: true, timeout: timeoutMs, maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
      resolve({ code: !error ? 0 : typeof error.code === 'number' ? error.code : -1, lines: `${stdout}\n${stderr}`.split(/\r?\n/).filter(line => line.trim()) });
    });
  });
}

/** Whether the skeleton layers the panel lists (GET /api/hands/correction) offer Smoothing. */
export const smoothingAvailable = plugins => plugins.some(p => p.owner === SMOOTHING.owner && p.id === SMOOTHING.id && p.available);

/**
 * The bench:hands commands a part uses: every one in `all`, or at least one of `any`. The turn and tune checks read them
 * before they record, whichever part runs; All steps of tune compares with each of them.
 */
export function benchCommandsFor(check, part = 'all') {
  if (check === 'turn') return { all: ['turn'], any: [] };
  if (check !== 'tune') return { all: [], any: [] };
  const each = [['turn'], ['fresh'], ['sweep', 'latencyVariants']];
  if (part === 'all') return { all: each.flat(), any: [] };
  if (part === 'capture') return { all: [], any: ['turn', 'fresh', 'sweep'] };
  return { all: each[Number(part.split('-')[0])] ?? [], any: [] };
}

/**
 * What a test needs built, or brought by Update, before Play: 'host' (XR Build's host built), 'hand-tracker' (its builds
 * current), 'camera-recorder' (BENCH_EXE), 'bench-hands' (the commands benchCommandsFor names), 'ascendis' (a built
 * Ascendis) and 'smoothing' (the Smoothing layer, for the shake variants that run it).
 */
export function buildNeedsFor(check, part = 'all') {
  if (check === 'cameraview') return ['host', 'hand-tracker'];
  if (check === 'recordings' && (part === 'all' || part === 'video')) return ['host'];  // Video records through the host; Photo and Hands do not need it built
  if (check === 'record') return ['camera-recorder', 'bench-hands'];
  if (check === 'turn' || check === 'tune') return ['host', 'hand-tracker', 'camera-recorder', 'bench-hands', 'ascendis'];
  if (check === 'shake' && SHAKE_VARIANTS.some(v => v.layer && (part === 'all' || v.file === part))) return ['smoothing'];
  return [];
}
