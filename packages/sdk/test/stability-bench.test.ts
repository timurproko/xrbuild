import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { benchmarkFiles, benchmarkRecording, DEFAULT_RECORDINGS, renderTable, type BenchReport } from './stability-bench.ts';
import { BUILTIN_VARIANTS, type Variant } from './stability.ts';
import { readHandsRecording } from './recording.ts';
import { temporaryDirectorySync } from '@xr-build/test-runner/temp';

const CLI = fileURLToPath(new URL('./stability-bench.ts', import.meta.url));
const TOUCH = DEFAULT_RECORDINGS[1];
const invoke = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 60000, maxBuffer: 10 * 1024 * 1024 });
function scratch<T>(t: TestContext, run: (dir: string) => T): T {
  return run(temporaryDirectorySync(t, { prefix: 'stability' }));
}

test('default CLI writes both fixtures, readable variant columns and parseable matching JSON', t => scratch(t, (dir) => {
  const path = join(dir, 'results.json'), result = invoke(['--json', path]);
  assert.equal(result.status, 0, result.stderr); assert.equal(result.stderr, '');
  const report: BenchReport = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(report.schemaVersion, 1); assert.equal(report.settings.seed, 12345);
  assert.deepEqual(report.recordings.map((r) => r.file), ['rig-2026-10-08.hands', 'touch-2026-10-09.hands']);
  assert.equal(result.stdout, renderTable(report));
  assert.match(result.stdout, /metric \| provider raw \| SDK defaults/);
  for (const r of report.recordings) {
    assert.equal(r.sha256.length, 64); assert.equal(r.schedules.length, 13);
    assert.equal(r.schedules.filter((s) => s.status === 'skipped').length, 0);
    for (const v of r.variants) {
      assert.equal(v.metrics.boneTracks[0].bones.length, 20);
      assert.match(result.stdout, new RegExp((v.metrics.still.rms! * 1000).toFixed(3).replace('.', '\\.')));
      assert.ok(v.faults.every((f) => f.result?.recovery.status === 'recovered'));
    }
  }
}));

test('JSON-only stdout is deterministic, path-neutral and configurable', () => {
  const args = [TOUCH, '--json=-', '--seed=9', '--lead=0', '--drops=2,5'];
  const a = invoke(args), b = invoke(args);
  assert.equal(a.status, 0, a.stderr); assert.equal(a.stdout, b.stdout); assert.equal(a.stderr, '');
  const report: BenchReport = JSON.parse(a.stdout);
  assert.equal(report.settings.leadMs, 0); assert.equal(report.settings.seed, 9);
  assert.deepEqual(report.settings.dropDurations, [2, 5]);
  assert.ok(!a.stdout.includes(TOUCH)); assert.ok(!a.stdout.includes('Date'));
  assert.equal(report.recordings[0].variants[0].metrics.lag.rms, 0);
});

test('same correction in multiple configurations appears as independent columns through explicit module loading', t => scratch(t, (dir) => {
  const module = join(dir, 'variants.mjs');
  writeFileSync(module, `
    const step = (frame, state, configuration) => {
      const next = structuredClone(frame);
      if (configuration.jointLimits) for (const h of next.hands) h.keypoints[8][0] += 0.001;
      return { frame: next, state: state + 1 };
    };
    export const variants = [false, true].map(jointLimits => ({
      name: 'dummy limits ' + (jointLimits ? 'on' : 'off'), sdk: true,
      configuration: { jointLimits }, correction: {
        initialState: () => 0,
        step: (frame, state) => step(frame, state, { jointLimits }),
      }
    }));
  `);
  const result = invoke([TOUCH, '--json=-', '--variants', module]);
  assert.equal(result.status, 0, result.stderr);
  const report: BenchReport = JSON.parse(result.stdout), variants = report.recordings[0].variants;
  assert.deepEqual(variants.slice(2).map((v) => v.configuration), [{ jointLimits: false }, { jointLimits: true }]);
  assert.equal(variants[2].metrics.lag.rms, variants[1].metrics.lag.rms);
  assert.notEqual(variants[3].metrics.lag.rms, variants[2].metrics.lag.rms);
  assert.match(renderTable(report), /provider raw \| SDK defaults \| dummy limits off \| dummy limits on/);
}));

test('programmatic extra configurations share schedules and start with fresh state every scenario', () => {
  const data = readHandsRecording(TOUCH), starts: number[] = [];
  const variants: Variant<number>[] = [false, true].map((jointLimits) => ({ name: `limits ${jointLimits}`, sdk: false,
    configuration: { jointLimits }, correction: { initialState: () => 0, step: (frame, state) => {
      if (state === 0) starts.push(0);
      return { frame, state: state + 1 };
    } } }));
  const result = benchmarkRecording(data, {}, variants);
  assert.equal(result.variants.length, 2);
  assert.deepEqual(result.variants[0].faults, result.variants[1].faults);
  assert.ok(starts.length >= 28); // one clean + 13 independent fault runs, per configuration
});

// The Dec 26 2026 nightly stopped the default CLI run at its 60 s limit; the built-in columns now reuse the replays the
// bench already makes for its reference and SDK comparisons, and must equal the same variants replayed on their own.
test('built-in columns that reuse replays equal copies of the built-in variants replayed independently', () => {
  const copies = BUILTIN_VARIANTS.map((v) => ({ ...v, name: `${v.name} copy` }));
  const { variants } = benchmarkRecording(readHandsRecording(TOUCH), {}, [...BUILTIN_VARIANTS, ...copies]);
  for (let i = 0; i < BUILTIN_VARIANTS.length; i++) {
    const reused = variants[i], independent = variants[BUILTIN_VARIANTS.length + i];
    assert.deepEqual(independent.metrics, reused.metrics, `${reused.name} clean metrics`);
    assert.deepEqual(independent.faults, reused.faults, `${reused.name} fault scenarios`);
    assert.ok(reused.faults.some((f) => f.metrics), `${reused.name} ran a fault scenario`);
  }
});

test('invalid options, unsafe output and bad modules fail nonzero without JSON contamination', t => scratch(t, (dir) => {
  for (const args of [['--seed', '-1'], ['--lead=NaN'], ['--lead=1001'], ['--drops=0'], ['--drops=1,'],
    ['--unknown=1'], ['--seed'], ['--seed=1', '--seed=2'], [TOUCH, '--json', TOUCH]]) {
    const result = invoke(args);
    assert.equal(result.status, 1, `${args.join(' ')}: ${result.stderr}`);
    assert.equal(result.stdout, ''); assert.match(result.stderr, /hand stability:/);
  }
  const module = join(dir, 'bad.mjs'); writeFileSync(module, 'export const variants = false;');
  const result = invoke(['--variants', module]);
  assert.equal(result.status, 1); assert.match(result.stderr, /variants array/);
}));

test('unique column names and valid options are enforced for programmatic callers too', () => {
  assert.throws(() => benchmarkRecording([], { seed: -1 }), /seed/);
  assert.throws(() => benchmarkRecording([], { dropDurations: [] }), /durations/);
  assert.throws(() => benchmarkRecording([], {}, [BUILTIN_VARIANTS[0], BUILTIN_VARIANTS[0]]), /unique/);
  assert.throws(() => benchmarkFiles([], { leadMs: Infinity }), /lead/);
});

test('help is available without loading recordings or starting any runtime', () => {
  const result = invoke(['--help']); assert.equal(result.status, 0); assert.match(result.stdout, /Usage:/); assert.equal(result.stderr, '');
});
