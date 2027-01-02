import { MODE_LANES, summarize } from './mode-matrix.mjs';
import { sampleHold } from './mode-lane.mjs';

/** The bar the MR look must meet: at most this much more p95 GPU time (ms) than the room as it is. */
export const GPU_BAR_MS = 0.2;
/** What the look variant saves beside the room as it is: half dimmed, half faded to the Tint. */
export const LOOK = Object.freeze({ brightness: 50, tintStrength: 50 });
const variants = [{ id: 'off', label: 'Room as it is', environment: null }, { id: 'look', label: 'Brightness 50% and Tint 50%', environment: LOOK }];
const same = (state, run, owner) => state.projectId === run.project.id && state.startedMs === owner.startedMs && state.phase === 'running'
  && state.headset?.frameReady && state.headset.frameDocument === owner.document && state.headset.environmentSession === owner.session;
const nearestRank = (values, p) => values.length ? [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(p / 100 * values.length) - 1)] : null;
const ms = value => Number.isFinite(value) ? `${value.toFixed(2)} ms` : 'missing';
export const gpuP95 = row => nearestRank(row?.gpu ?? [], 95);

/** The log lines and the cost of the look: p95 GPU time beside the room as it is, and the frame times the page reported. */
export function environmentMrResults(rows, quest) {
  const lines = [`MR Environment cost on ${quest ?? 'the Quest'}: the room as it is, then Brightness 50% and Tint 50%, one Quest session each.`];
  for (const variant of variants) {
    const row = rows.find(item => item.id === variant.id), frames = row?.frames ? summarize([], row.frames) : null, gpu = row?.gpu ?? [];
    lines.push(`${variant.label}: GPU time p95 ${ms(gpuP95(row))} (median ${ms(nearestRank(gpu, 50))}, ${gpu.length} traces); frame time ${frames ? `p50 ${frames.p50.toFixed(1)} ms, p95 ${frames.p95.toFixed(1)} ms, p99 ${frames.p99.toFixed(1)} ms (${frames.count} frames)` : 'missing'}.`);
    if (row?.look) lines.push(`${variant.label} look: ${row.look}.`);
  }
  const off = gpuP95(rows.find(row => row.id === 'off')), look = gpuP95(rows.find(row => row.id === 'look'));
  if (Number.isFinite(off) && Number.isFinite(look)) lines.push(`Cost of the look: ${look - off >= 0 ? '+' : ''}${(look - off).toFixed(2)} ms p95 GPU time against the bar of ${GPU_BAR_MS} ms.`);
  return lines;
}

export async function environmentMrCheck(run, options, { step, begin, withRelaunch, ask, answer, signal, profiler, sample = sampleHold }) {
  const rows = [], missing = [], faults = [];
  const quest = profiler ? String(await profiler.run(['getprop', 'ro.product.model'], 10000).catch(() => '')).trim() || null : null;
  if (!profiler) missing.push('GPU time was not read: no GPU profiler over the cable.');
  // The test copy is reused: what its Headset Run values held before is put back, also after Stop or an error.
  const kept = await run.headsetGeneral();
  try {
  if (begin(options, 'compare')) for (const variant of variants) {
    signal?.throwIfAborted();
    step(`MR Environment: ${variant.label}`);
    await run.setHeadsetEnvironment(variant.environment);
    let frames = null, look = null, owner = null;
    const gpu = [];
    const row = await withRelaunch(run, () => run.runHeadsetLane(MODE_LANES[0], 8, step, {
      offHead: true, targets: [],
      during: async (mode, _phase, next) => {
        if (mode !== 'mr') return;
        const initial = await run.state();
        owner = { startedMs: run.startedMs, document: initial.headset?.frameDocument, session: initial.headset?.environmentSession };
        if (!owner.document || !Number.isInteger(owner.session) || !same(initial, run, owner)) throw new Error('The headset session changed before sampling.');
        // One GPU trace after another while the frame times are read: each is the eye surface's GPU ms of one frame.
        let reading = true;
        const traces = (async () => { while (profiler && reading && !next.moved()) { const traced = await profiler.trace(); if (traced?.surface.ms != null) gpu.push(traced.surface.ms); else break; } })();
        try { ({ frames } = await sample(run, owner.document, 8, next, 'Reading the result.', owner.session)); } finally { reading = false; await traces; }
        if (!same(await run.state(), run, owner)) throw new Error('The headset session changed while sampling.');
        if (variant.id === 'look' && answer && !next.moved()) {
          run.wear?.begin();
          try { look = await ask('Put on the headset. Is the room darker and tinted orange?', ['Yes', 'No']); }
          finally { run.wear?.end(); }
          if (!same(await run.state(), run, owner)) look = null;
        }
      },
    }));
    rows.push({ id: variant.id, frames, gpu, look });
    if (row.skipped || !row.drawn || !row.stillRunning || row.movedOn) missing.push(`${variant.label}: the headset session was not measured.`);
    if (!frames) missing.push(`${variant.label}: frame times missing.`);
    if (profiler && gpu.length < 5) missing.push(`${variant.label}: fewer than 5 GPU traces.`);
    if (look === 'No') faults.push(`${variant.label}: the room did not look darker and tinted.`);
    if (variant.id === 'look' && !look) missing.push('Look check missing.');
    if (row.movedOn || signal?.aborted) break;
  }
  } finally { await run.restoreHeadsetGeneral(kept); }
  if (rows.length < variants.length) missing.push('Both variants were not measured.');
  const off = gpuP95(rows.find(row => row.id === 'off')), look = gpuP95(rows.find(row => row.id === 'look'));
  if (Number.isFinite(off) && Number.isFinite(look) && look - off > GPU_BAR_MS) faults.push(`The look costs ${(look - off).toFixed(2)} ms more p95 GPU time, over the bar of ${GPU_BAR_MS} ms.`);
  return { phases: [], results: environmentMrResults(rows, quest), faults, missing };
}
