// Explicit offline CLI. Importing this module does not run a benchmark or open any device.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { HandsMessage } from '../src/protocol.ts';
import { readHandsRecording } from './recording.ts';
import { baselineMetrics, BUILTIN_VARIANTS, effectiveOptions, METRIC_SETTINGS, replayVariant, type Variant } from './stability.ts';
import { FAULT_SETTINGS, faultRecovery, faultSchedules, injectFault } from './stability-faults.ts';
import { stabilizerMetrics, pinchMetrics, matchedAngles, rigidFaultResponse } from './stabilizer-metrics.ts';
import { jointGateMetrics } from './joint-gate-metrics.ts';

export const DEFAULT_RECORDINGS = ['rig-2026-10-08.hands', 'touch-2026-10-09.hands'].map((f) => fileURLToPath(new URL(`./data/${f}`, import.meta.url)));
export interface BenchOptions { seed: number; leadMs: number; dropDurations: number[] }
export const DEFAULT_BENCH: BenchOptions = { seed: 12345, leadMs: 30, dropDurations: [1, 3, 10] };
function validateOptions(o: BenchOptions) {
  if (!Number.isInteger(o.seed) || o.seed < 0 || o.seed > 0xffffffff) throw new Error('seed must be an unsigned 32-bit integer');
  if (!Number.isFinite(o.leadMs) || o.leadMs < 0 || o.leadMs > 1000) throw new Error('lead must be between 0 and 1000 ms');
  if (!o.dropDurations.length || o.dropDurations.some((n) => !Number.isInteger(n) || n < 1 || n > 10000)) throw new Error('drop durations must be integers between 1 and 10000');
}
function validateVariants(variants: Variant<any>[]) {
  const names = new Set<string>();
  for (const v of variants) {
    if (!v || typeof v.name !== 'string' || !v.name.trim() || /[\r\n|]/.test(v.name) || names.has(v.name) || typeof v.sdk !== 'boolean') throw new Error('variants require unique nonempty table-safe names and a boolean sdk setting');
    names.add(v.name);
    if (v.correction && (typeof v.correction.initialState !== 'function' || typeof v.correction.step !== 'function')) throw new Error(`invalid correction: ${v.name}`);
    if (v.configuration) JSON.stringify(v.configuration); // Reject cycles before expensive replay.
  }
}

/** Additional variants may share a correction function but close over different configurations. */
export function benchmarkRecording(frames: HandsMessage[], options: Partial<BenchOptions> = {}, variants: Variant<any>[] = BUILTIN_VARIANTS) {
  const settings = { ...DEFAULT_BENCH, ...options }; validateOptions(settings); validateVariants(variants);
  const reference = replayVariant(frames, BUILTIN_VARIANTS[0], settings.leadMs);
  const schedules = faultSchedules(frames, settings.seed, settings.dropDurations, settings.leadMs);
  const sdkShown=replayVariant(frames,BUILTIN_VARIANTS[1],settings.leadMs);
  const sdkFaults=schedules.map(s=>s.status==='scheduled'?replayVariant(injectFault(frames,s),BUILTIN_VARIANTS[1],settings.leadMs):null);
  const metrics=(shown:ReturnType<typeof replayVariant>,capture:ReturnType<typeof replayVariant>,sdk:ReturnType<typeof replayVariant>,input=frames)=>({
    ...baselineMetrics(reference,shown,settings.leadMs,capture),stabilizer:stabilizerMetrics(reference,capture),gate:jointGateMetrics(input,capture),
    pinch:pinchMetrics(reference,capture),matchedAngles:matchedAngles(sdk,shown)});
  return { frames: frames.length, schedules, variants: variants.map((variant) => {
    // A replay depends only on its frames, variant and lead, so the built-in variants reuse the reference and SDK replays above.
    const reused = (scenario?: number) => variant === BUILTIN_VARIANTS[0] && scenario === undefined ? reference
      : variant === BUILTIN_VARIANTS[1] ? (scenario === undefined ? sdkShown : sdkFaults[scenario]!) : undefined;
    const shown = reused() ?? replayVariant(frames, variant, settings.leadMs), captureShown=replayVariant(frames,variant,0);
    return { name: variant.name, sdk: variant.sdk, configuration: variant.configuration ?? null, options: effectiveOptions(variant),
      metrics: metrics(shown,captureShown,sdkShown),
      faults: schedules.map((schedule, scenario) => {
        if(schedule.status!=='scheduled') return {scenario,result:null,metrics:null};
        const injected=injectFault(frames,schedule),faulted=reused(scenario)??replayVariant(injected,variant,settings.leadMs),faultCapture=replayVariant(injected,variant,0);
        return {scenario,result:faultRecovery(reference,shown,faulted,schedule,settings.leadMs),metrics:metrics(faulted,faultCapture,sdkFaults[scenario]!,injected),
          rigidResponse:schedule.kind==='whole-hand'?rigidFaultResponse(captureShown,faultCapture,schedule.startFrame,schedule.endFrame,schedule.offset,schedule.handId):null};
      }),
    };
  }) };
}
export interface RecordingResult extends ReturnType<typeof benchmarkRecording> { file: string; sha256: string }
export interface BenchReport {
  schemaVersion: 1;
  reference: string;
  units: { distance: string; time: string; angle: string; cv: string; speed: string };
  settings: BenchOptions & { metrics: typeof METRIC_SETTINGS; faults: typeof FAULT_SETTINGS };
  recordings: RecordingResult[];
}
export function benchmarkFiles(files = DEFAULT_RECORDINGS, options: Partial<BenchOptions> = {}, variants: Variant<any>[] = BUILTIN_VARIANTS): BenchReport {
  const settings = { ...DEFAULT_BENCH, ...options }; validateOptions(settings); validateVariants(variants);
  return { schemaVersion: 1, reference: 'untouched provider recording, not independent physical ground truth',
    units: { distance: 'metres', time: 'milliseconds', angle: 'degrees', cv: 'ratio', speed: 'metres/second' },
    settings: { ...settings, metrics: METRIC_SETTINGS, faults: FAULT_SETTINGS },
    recordings: files.map((file) => {
      const frames = readHandsRecording(file);
      if (!frames.length) throw new Error(`no hand frames in ${basename(file)}`);
      return { file: basename(file), sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), ...benchmarkRecording(frames, settings, variants) };
    }),
  };
}
const fmt = (n: number | null, multiplier = 1) => n === null ? 'n/a' : (n * multiplier).toFixed(3);
function table(headers: string[], rows: string[][]) {
  return [headers, headers.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
}
export function renderTable(report: BenchReport): string {
  const lines = [`Hand stability: seed ${report.settings.seed}, display lead ${report.settings.leadMs} ms`,
    'Distances below: mm; bone CV: percent. Reference is recorded provider data, not physical ground truth.'];
  for (const r of report.recordings) {
    const columns = ['metric', ...r.variants.map((v) => v.name)];
    const row = (name: string, get: (v: RecordingResult['variants'][number]) => string) => [name, ...r.variants.map(get)];
    lines.push(`\n## ${r.file} (${r.frames} frames, SHA-256 ${r.sha256})`, table(columns, [
      row('capture all RMS / P95 mm (samples/eligible)',v=>`${fmt(v.metrics.capture.all.rms,1000)} / ${fmt(v.metrics.capture.all.p95,1000)} (${v.metrics.capture.all.samples}/${v.metrics.capture.all.eligible})`),
      row('capture still RMS / P95 mm (samples/eligible)',v=>`${fmt(v.metrics.capture.still.rms,1000)} / ${fmt(v.metrics.capture.still.p95,1000)} (${v.metrics.capture.still.samples}/${v.metrics.capture.still.eligible})`),
      row('still jitter RMS mm (samples/eligible)', (v) => `${fmt(v.metrics.still.rms, 1000)} (${v.metrics.still.samples}/${v.metrics.still.eligible})`),
      row('display lag RMS / P95 mm (samples/eligible)', (v) => `${fmt(v.metrics.lag.rms, 1000)} / ${fmt(v.metrics.lag.p95, 1000)} (${v.metrics.lag.samples}/${v.metrics.lag.eligible})`),
      row('bone CV median / worst %', (v) => `${fmt(v.metrics.boneCv.median, 100)} / ${fmt(v.metrics.boneCv.worst, 100)}`),
      row('angle jumps / eligible', (v) => `${v.metrics.angleJumps.count} / ${v.metrics.angleJumps.eligible}`),
      row('capture gate rejected / input joint-frames',v=>`${v.metrics.gate.gatedJointFrames} / ${v.metrics.gate.jointFrames}`),
      row('capture gate exact observed / observed',v=>`${v.metrics.gate.exactObservedJointFrames} / ${v.metrics.gate.observedJointFrames}`),
      row('angle jump P95 / max deg', (v) => `${fmt(v.metrics.angleJumps.sizeDeg.p95)} / ${fmt(v.metrics.angleJumps.sizeDeg.peak)}`),
    ]));
    lines.push('\n### All 20 bone CVs per track (%)');
    const tracks = new Set(r.variants.flatMap((v) => v.metrics.boneTracks.map((t) => t.track)));
    const boneRows: string[][] = [];
    for (const track of tracks) for (let b = 0; b < 20; b++) {
      const first = r.variants.flatMap((v) => v.metrics.boneTracks).find((t) => t.track === track)!.bones[b];
      boneRows.push(row(`${track} bone ${first.parent}-${first.child}`, (v) => fmt(v.metrics.boneTracks.find((t) => t.track === track)?.bones[b].cv ?? null, 100)));
    }
    lines.push(table(columns, boneRows));
    lines.push('\n### Independent fault scenarios');
    r.schedules.forEach((s, i) => {
      if (s.status === 'skipped') { lines.push(`${s.kind} ${s.duration}f: skipped (${s.reason})`); return; }
      lines.push(`\n${i}: ${s.kind} ${s.duration}f, hand ${s.handId}, joints ${s.joints.join(',')}, frames ${s.startFrame}-${s.endFrame}`, table(columns, [
        row('during affected RMS / peak mm', (v) => { const x = v.faults[i].result!; return `${fmt(x.during.affected.rms, 1000)} / ${fmt(x.during.affected.peak, 1000)}`; }),
        row('during all-joint RMS / peak mm', (v) => { const x = v.faults[i].result!; return `${fmt(x.during.all.rms, 1000)} / ${fmt(x.during.all.peak, 1000)}`; }),
        row('fault-induced peak during / after mm', (v) => { const x = v.faults[i].result!; return `${fmt(x.during.excess.peak, 1000)} / ${fmt(x.after.excess.peak, 1000)}`; }),
        row('recovery ms / status', (v) => { const x = v.faults[i].result!.recovery; return `${fmt(x.ms)} / ${x.status}`; }),
        row('fault-stream jitter / lag RMS mm', (v) => { const m=v.faults[i].metrics!;return `${fmt(m.still.rms,1000)} / ${fmt(m.lag.rms,1000)}`; }),
        row('fault-stream bone CV median / worst %', (v) => { const m=v.faults[i].metrics!;return `${fmt(m.boneCv.median,100)} / ${fmt(m.boneCv.worst,100)}`; }),
        row('fault-stream angle jumps / eligible', (v) => { const m=v.faults[i].metrics!;return `${m.angleJumps.count} / ${m.angleJumps.eligible}`; }),
      ]));
    });
  }
  return lines.join('\n') + '\n';
}

const USAGE = `Usage: node packages/sdk/test/stability-bench.ts [recording.hands ...]
  --seed N           unsigned 32-bit seed (default 12345)
  --lead N           display lead milliseconds (default 30)
  --drops N,N,...     zero-score durations in frames (default 1,3,10)
  --json PATH        write JSON plus table on stdout; '-' emits only JSON
  --variants PATH    trusted local module exporting additional 'variants' array
  --help             show this help; importing the module never runs the CLI
`;
export async function main(args = process.argv.slice(2)) {
  const options: Partial<BenchOptions> = {}, files: string[] = [], seen = new Set<string>();
  let json: string | undefined, modulePath: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help') { process.stdout.write(USAGE); return; }
    if (!arg.startsWith('--')) { files.push(arg); continue; }
    const eq = arg.indexOf('='), key = eq < 0 ? arg : arg.slice(0, eq);
    if (!['--seed', '--lead', '--drops', '--json', '--variants'].includes(key) || seen.has(key)) throw new Error(`unknown or repeated option: ${key}`);
    seen.add(key);
    const value = eq < 0 ? args[++i] : arg.slice(eq + 1);
    if (!value || value.startsWith('--')) throw new Error(`missing value for ${key}`);
    if (key === '--seed') options.seed = Number(value);
    if (key === '--lead') options.leadMs = Number(value);
    if (key === '--drops') {
      if (!/^\d+(,\d+)*$/.test(value)) throw new Error('drops must be a comma-separated integer list');
      options.dropDurations = value.split(',').map(Number);
    }
    if (key === '--json') json = value;
    if (key === '--variants') modulePath = value;
  }
  const inputs = files.length ? files : DEFAULT_RECORDINGS;
  if (json && json !== '-' && inputs.some((f) => resolve(f).toLowerCase() === resolve(json).toLowerCase())) throw new Error('JSON destination must not overwrite a recording');
  const variants = [...BUILTIN_VARIANTS];
  if (modulePath) {
    const loaded = await import(pathToFileURL(resolve(modulePath)).href);
    if (!Array.isArray(loaded.variants)) throw new Error('variant module must export a variants array');
    variants.push(...loaded.variants);
  }
  const report = benchmarkFiles(inputs, options, variants), serialized = JSON.stringify(report, null, 2) + '\n';
  if (json === '-') process.stdout.write(serialized);
  else { if (json) writeFileSync(json, serialized); process.stdout.write(renderTable(report)); }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => { console.error(`hand stability: ${error.message}`); process.exitCode = 1; });
}
