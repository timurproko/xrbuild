import fs from 'node:fs';
import path from 'node:path';
import { BENCH_CASE_TIMEOUT_S, REPLAY_CASE_LIMIT_S, runReplayCases } from './replay-cases.mjs';
import { ENGINE_NAMES, parseTable, sweepRows, tensorrtGaps, tensorrtState, tuneVerdicts } from './tune.mjs';

const RATES = [28, 50];
const ENGINES = ['tensorrt', 'cuda'];
const VARIANTS = {
  raw: 'Unfiltered reference', baseline: 'Shipped settings', 'search-every-10': 'Second-hand search',
  'depth-box-0.5': 'Wider depth sample', 'filter-1.5-40-3': 'Lighter smoothing',
  'filter-pass-through': 'Near-zero smoothing', combined: 'Combined settings',
};
const DURATIONS = [60, 40];
const PROBE = { engine: 'cuda', seconds: 60, wait: false, timeout: 30, label: 'Timeout check' };
const quote = value => `"${value}"`;
const read = (file, what) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw new Error(`The case ${what} could not be read.`); }
};
const tableLines = lines => lines.filter(line => line.trim().startsWith('|'));
const savedFile = lines => lines.map(line => /^saved (.+[.]json)\s*$/i.exec(line.trim())?.[1]).filter(Boolean).at(-1);
const decision = verdict => /^(yes|no)\b/i.exec(verdict)?.[1];

function entriesFor(workspace, file, item, recording, tag) {
  if (!file || !path.isAbsolute(file) || path.relative(path.join(workspace, 'bench', 'results'), path.dirname(file)) !== '') {
    throw new Error('The benchmark did not save its case manifest.');
  }
  const doc = read(file, 'manifest'), entry = Array.isArray(doc?.entries) ? doc.entries[0] : null;
  if (doc?.status !== 'complete' || doc.recording !== path.basename(recording) || doc.inference !== item.engine ||
    doc.entries?.length !== 1 || !entry?.label?.endsWith(`-${tag}`) || typeof entry.resultFile !== 'string' ||
    !entry.resultFile.endsWith('.json') || entry.resultFile !== path.basename(entry.resultFile) ||
    (item.variant ? entry.name !== item.variant || entry.trackingFps !== item.rate
      : doc.seconds !== item.seconds || entry.inference !== item.engine || entry.turnWait !== item.wait)) {
    throw new Error('The benchmark saved a different or incomplete case.');
  }
  const result = read(path.join(path.dirname(file), entry.resultFile), 'result');
  if (result?.inference !== item.engine || result.settings?.recording !== path.basename(recording) ||
    !(result.metrics?.trackingHz?.p50 > 0) || (!item.variant && (!(result.metrics?.pageFps?.p50 > 0) || !(result.seconds >= item.seconds - 1)))) {
    throw new Error('The case did not measure the required frame rates.');
  }
  return { ...entry, engine: item.engine, result };
}

async function runCases(cases, { bench, workspace, recording, appDir, host, tag, signal, progress, reading }) {
  return runReplayCases(cases, { signal, run: async (item, { signal, index, timeoutSeconds }) => {
    progress(`Case ${index + 1} of ${cases.length}: ${item.label}`);
    const mode = item.variant ? `sweep --latency-variants --variants ${item.variant} --tracking-fps-list ${item.rate}`
      : `turn --wait ${item.wait ? 'on' : 'off'} --seconds ${item.seconds}`;
    const caseTag = `${tag}-${index + 1}`;
    const common = `--inference ${item.engine} --recording ${quote(recording)} --tag ${caseTag} --app-dir ${quote(appDir)}${host ? ` --host ${quote(host)}` : ''}`;
    const { code, lines } = await bench(`${mode} ${common} --timeout-seconds ${item.timeout ?? timeoutSeconds}`, signal);
    const file = savedFile(lines);
    if (item === PROBE && code === 3 && !file && lines.some(line => /^no verdict: .*time budget/i.test(line.trim()))) return { probeStopped: true };
    if (code === 3 && lines.some(line => /^no verdict:/i.test(line.trim()))) throw Object.assign(new Error('Benchmark time limit reached.'), { code: 'REPLAY_TIMEOUT' });
    if (code !== 0) throw new Error(`Benchmark failed (code ${code}).`);
    if (item === PROBE) throw new Error('The short deadline did not stop the case without a verdict.');
    const run = entriesFor(workspace, file, item, recording, caseTag);
    signal.throwIfAborted();
    reading?.(run);
    return { file, run };
  } });
}

const failure = cases => cases.filter(c => c.status !== 'recorded');
const caseLines = cases => cases.map(c => {
  if (c.status === 'not-run') return `${c.item.label}: not run.`;
  const elapsed = `${c.elapsed.toFixed(1)} s`;
  if (c.value?.probeStopped) return `${c.item.label}: stopped with no verdict or saved case in ${elapsed} (${PROBE.timeout} s budget).`;
  if (c.status !== 'recorded') return `${c.item.label}: ${c.status} after ${elapsed}. ${c.error?.message ?? ''}`.trimEnd();
  const r = c.value.run.result, m = r.metrics;
  const sample = Number.isFinite(r.seconds) ? `; ${r.seconds} s sampled` : '';
  return `${c.item.label}: ${elapsed} elapsed (${BENCH_CASE_TIMEOUT_S} s budget)${sample}; tracking ${m.trackingHz.p50} fps${m.pageFps ? `, page ${m.pageFps.p50} fps` : ''}.`;
});
const missingCase = cases => failure(cases).map(c => `${c.item.label}: ${c.status}.`);
const tensorGaps = cases => tensorrtGaps(cases.flatMap(c => c.value?.run ? [c.value.run] : []));
const filesFor = (rows, io) => rows.map(c => quote(path.relative(io.workspace, c.value.file))).join(' ');

async function reportCases(io, args) {
  if (io.signal?.aborted) return null;
  try {
    const report = await io.bench(args, io.signal);
    return io.signal?.aborted ? null : report;
  } catch (error) {
    if (!io.signal?.aborted) throw error;
    return null;
  }
}

export async function sweepBatch(engine, io) {
  const cases = RATES.flatMap(rate => Object.entries(VARIANTS).map(([variant, name]) => ({ engine, rate, variant, label: `${rate} fps · ${name}` })));
  const rows = await runCases(cases, io);
  const timings = caseLines(rows), missing = [...missingCase(rows), ...tensorGaps(rows)];
  if (missing.length || io.signal?.aborted) return { cases: timings, results: [...timings, '', 'No sweep verdict.'], missing, faults: rows.filter(c => c.status === 'failed').map(c => `${c.item.label}: ${c.error.message}`) };
  const report = await reportCases(io, `sweep-report ${filesFor(rows, io)} --recording ${quote(io.recording)} --engines ${engine} --tracking-fps-list ${RATES.join(',')} --latency-variants --tag ${io.tag}`);
  const table = tableLines(report?.lines ?? []), measured = sweepRows(table);
  if (report?.code !== 0 || measured.length !== cases.length || !cases.every(({ rate, variant }) => measured.some(row => row.rate === String(rate) && row.name === variant))) {
    return { cases: timings, results: [...timings, '', 'No sweep verdict.'], missing: ['The sweep report did not cover every case.'] };
  }
  const runs = rows.map(c => ({ engine, notes: c.value.run.result.notes }));
  const verdicts = tuneVerdicts({ sweeps: { [ENGINE_NAMES[engine]]: { rows: measured } }, runs });
  return { cases: timings, results: [...timings, '', ...report.lines.filter(line => /shipped settings/.test(line)), ...table, '', ...verdicts], closing: ['Verdicts, one per setting:', ...verdicts] };
}

async function turnPair(rows, io) {
  if (io.signal?.aborted || rows.length !== 2 || failure(rows).length || tensorGaps(rows).length) return null;
  const report = await reportCases(io, `turn-report ${filesFor(rows, io)}`);
  const table = tableLines(report?.lines ?? []), parsed = parseTable(table);
  const verdict = parsed.rows.find(row => row[parsed.header.indexOf('Engine')] === rows[0].item.engine)?.[parsed.header.indexOf('Wait helps')];
  if (report?.code !== 0 || !decision(verdict)) return null;
  return { table, verdict, runs: rows.map(c => c.value.run) };
}

const turnCases = (engine, seconds) => [false, true].map(wait => ({ engine, seconds, wait,
  label: `${ENGINE_NAMES[engine]} · ${seconds} s · Turn wait ${wait ? 'on' : 'off'}` }));

export async function turnBatch(engine, io) {
  const rows = await runCases(turnCases(engine, 60), io);
  const pair = await turnPair(rows, io), results = caseLines(rows);
  if (!pair) return { cases: results, results: [...results, '', 'No Turn wait verdict.'], missing: [...missingCase(rows), ...tensorGaps(rows), 'Both matching cases are required for a Turn wait verdict.'] };
  for (const [i, run] of pair.runs.entries()) {
    try { run.report = fs.readFileSync(path.join(path.dirname(rows[i].value.file), run.resultFile.replace(/[.]json$/, '.md')), 'utf8'); } catch { /* The Markdown report is optional. */ }
  }
  return { cases: [...results], results, pair, files: rows.map(c => c.value.file) };
}

const within = (reference, reading, tolerance) => Math.abs(reference - reading) <= tolerance;
function ratesAgree(reference, shorter) {
  return reference.runs.every((run, i) => {
    const a = run.result.metrics, b = shorter.runs[i].result.metrics;
    return within(a.trackingHz.p50, b.trackingHz.p50, a.trackingHz.p50 * 0.05) && within(a.pageFps.p50, b.pageFps.p50, 1);
  });
}

export async function turnWindowBatch(io) {
  const plan = [PROBE, ...ENGINES.flatMap(engine => DURATIONS.flatMap(seconds => turnCases(engine, seconds)))];
  const rows = await runCases(plan, io), [probe, ...measurements] = rows;
  const cases = caseLines(rows), results = [...cases], missing = [...missingCase(measurements), ...tensorGaps(measurements)];
  if (!probe.value?.probeStopped || probe.elapsed > PROBE.timeout + (REPLAY_CASE_LIMIT_S - BENCH_CASE_TIMEOUT_S)) missing.push('The deliberate timeout did not stop cleanly.');
  for (const engine of ENGINES) {
    const pairs = [];
    for (const seconds of DURATIONS) {
      const group = measurements.filter(c => c.item.engine === engine && c.item.seconds === seconds);
      const pair = await turnPair(group, io);
      results.push(`${ENGINE_NAMES[engine]} · ${seconds} s: ${pair?.verdict ?? 'no verdict'}.`);
      pairs.push(pair);
    }
    const [reference, shorter] = pairs;
    if (!reference || !shorter || decision(reference.verdict) !== decision(shorter.verdict) || !ratesAgree(reference, shorter)) {
      missing.push(`${ENGINE_NAMES[engine]}: the shorter window was not shown comparable.`);
    }
  }
  if (tensorrtState(measurements.flatMap(c => c.value?.run ? [{ engine: c.item.engine, notes: c.value.run.result.notes }] : [])).ran !== true) missing.push('TensorRT measurements were not confirmed.');
  if (io.signal?.aborted) missing.push('The measurement check was stopped.');
  if (measurements.some(c => c.elapsed > BENCH_CASE_TIMEOUT_S)) missing.push('A normal case exceeded 270 seconds end to end.');
  results.push('', missing.length ? 'Shorter Turn wait window: not verified.' : 'Shorter Turn wait window: comparable on both engines.');
  return { cases, results, missing };
}
