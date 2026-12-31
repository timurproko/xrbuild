// The Headset VR and MR lane matrix (docs/pc-checks.md): the lanes, and the log lines read from what each lane measured.

const LINKS = [['cable', 'Cable'], ['wifi', 'Wi-Fi']];
const ENTRIES = [['xr', 'runtime', 'XR Build Dev'], ['meta', 'manual', 'Meta Browser (manual)']];
const SERVERS = [['dev', 'Dev server'], ['built', 'Built']];

/** Every link, entry and server the Run offers, each one step of the test. */
// The cable with XR Build Dev and the Dev server is the one lane that also starts in saved MR, so both directions are covered from both starts.
const BOTH_STARTS = 'cable-xr-dev';
export const MODE_LANES = LINKS.flatMap(([connection, link]) => ENTRIES.flatMap(([key, entry, lane]) => SERVERS.map(([server, serverName]) => (
  { id: `${connection}-${key}-${server}`, connection, entry, server, starts: `${connection}-${key}-${server}` === BOTH_STARTS ? ['vr', 'mr'] : ['vr'], name: `${link} · ${lane} · ${serverName}`, lane: entry === 'runtime' ? 'XR Build Dev' : 'Meta Browser' }))));

/** The step that starts a page that keeps VR native, to say what the alpha-blend session costs. */
export const NATIVE_STEP = { id: 'native', name: 'Native VR reference' };

// Refresh rates a Quest offers; the page cannot read the session's own, so the closest one to the page's top rate stands for it.
const QUEST_RATES = [60, 72, 80, 90, 120];

const nearestRank = (sorted, p) => sorted[Math.max(0, Math.ceil(p / 100 * sorted.length) - 1)];
const ms = x => `${x.toFixed(1)} ms`;
const signed = (x, unit, digits = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(digits)} ${unit}`;
const nearestRate = hz => QUEST_RATES.reduce((best, rate) => Math.abs(rate - hz) < Math.abs(best - hz) ? rate : best);

// The runtime's histogram (xr-frame-times.ts): 0.5 ms bins, the last holding every frame of 100 ms and over.
const BIN_MS = 0.5, BINS = 200;
const binMs = bin => bin >= BINS ? BINS * BIN_MS : (bin + 0.5) * BIN_MS;

/** The frames the page drew between two of its reports: counts by bin, and the session's refresh rate when it reported one. */
export function framesBetween(first, last) {
  const counts = new Array(BINS + 1).fill(0);
  for (const [bin, count] of last.bins) counts[bin] += count;
  for (const [bin, count] of first.bins) counts[bin] -= count;
  return { counts, frameRate: last.frameRate ?? first.frameRate ?? null };
}

/** Histograms of several stretches as one, for the stretches that share an appearance. */
const merge = hists => ({ counts: hists[0].counts.map((_, bin) => hists.reduce((sum, h) => sum + h.counts[bin], 0)), frameRate: hists.map(h => h.frameRate).find(Boolean) ?? null });

/**
 * One appearance as frame-time percentiles, the refresh rate and the frames missed against it. From the page's per-frame histogram
 * when it sent one (`frames`), each frame counted in its bin; otherwise from the host's per-second readings [{ pageFps, frameMs }],
 * where a percentile is of seconds and a refresh rate is the Quest rate closest to the page's top rate. Null with neither.
 */
export function summarize(samples, frames = null) {
  const total = frames?.counts.reduce((sum, n) => sum + n, 0) ?? 0;
  if (total > 0) {
    const at = p => { let seen = 0; for (let bin = 0; bin <= BINS; bin++) { seen += frames.counts[bin]; if (seen >= Math.ceil(p / 100 * total)) return binMs(bin); } return binMs(BINS); };
    const refresh = frames.frameRate ? nearestRate(frames.frameRate) : nearestRate(1000 / at(50)), nominal = 1000 / refresh;
    let missed = 0, slow = 0;
    frames.counts.forEach((count, bin) => { missed += count * Math.max(0, Math.round(binMs(bin) / nominal) - 1); if (binMs(bin) > 1.5 * nominal) slow += count; });
    return { source: 'frames', count: total, p50: at(50), p95: at(95), p99: at(99), refresh, refreshFrom: frames.frameRate ? 'session' : 'frame times', missed, missedShare: missed / (total + missed), slow };
  }
  const seen = samples.filter(s => Number.isFinite(s.pageFps) && Number.isFinite(s.frameMs) && s.frameMs > 0);
  if (!seen.length) return null;
  const times = seen.map(s => s.frameMs).sort((x, y) => x - y), rates = seen.map(s => s.pageFps).sort((x, y) => x - y);
  const refresh = nearestRate(nearestRank(rates, 90));
  const missed = Math.round(seen.reduce((sum, s) => sum + Math.max(0, refresh - s.pageFps), 0));
  return { source: 'seconds', count: seen.length, p50: nearestRank(times, 50), p95: nearestRank(times, 95), p99: nearestRank(times, 99), refresh, refreshFrom: 'page rate', missed,
    missedShare: missed / (refresh * seen.length), slow: seen.filter(s => s.frameMs > 1.5 * 1000 / refresh).length };
}

const read = s => !s ? 'no frame-time reading' : s.source === 'frames'
  ? `frame time p50 ${ms(s.p50)} / p95 ${ms(s.p95)} / p99 ${ms(s.p99)} over ${s.count} frames, refresh ${s.refresh} Hz (${s.refreshFrom}), missed frames ${s.missed} (${(s.missedShare * 100).toFixed(1)}% of ${s.count + s.missed}), ${s.slow} frames over 1.5 intervals`
  : `frame time p50 ${ms(s.p50)} / p95 ${ms(s.p95)} / p99 ${ms(s.p99)} over ${s.count} per-second readings (the page sent no frame histogram), refresh ${s.refresh} Hz (${s.refreshFrom}), missed frames ${s.missed} (${(s.missedShare * 100).toFixed(1)}% of ${s.refresh * s.count}), ${s.slow} of ${s.count} s over 1.5 intervals`;

const pooled = (row, mode) => {
  const phases = (row.phases ?? []).filter(p => p.mode === mode), hists = phases.map(p => p.frames).filter(Boolean);
  return summarize(phases.flatMap(p => p.samples), hists.length ? merge(hists) : null);
};

/**
 * The lane lines of one log. `rows` holds a result per lane the run began, skipped or measured, in the order begun; `native` is the
 * native-VR reference's result when its step ran. A lane the Quest could not run is named with its reason, never counted as a pass.
 */
export function matrixResults(rows, native = null) {
  const lines = ['Headset VR and MR lanes (each starts in saved VR, the cable XR Build Dev Dev server lane also in saved MR, switches to the other and back by itself and leaves the app\'s settings as it found them;',
    'frame times are every XR frame the page drew, from its histogram, or its per-second readings where it sent none):'];
  for (const row of rows) {
    if (row.skipped) { lines.push(`  ${row.name}: skipped, ${row.skipped}`); continue; }
    if (row.movedOn) lines.push(`  ${row.name}: moved on by the person, so this is not a measured result.`);
    if (!row.drawn) { lines.push(`  ${row.name}: no immersive frame was drawn`); continue; }
    const through = row.through === row.lane ? '' : ` (asked for ${row.lane}, started through ${row.through})`;
    lines.push(`  ${row.name}: ${row.through}${through}${row.fellBack ? ', MR was not available and fell back to VR' : ''}${row.stillRunning ? '' : ', but the run had ended when it was read'}`);
    if (row.switches?.length) for (const change of row.switches) lines.push(`    Live switch to ${change.mode.toUpperCase()}: confirmed in ${change.elapsedMs} ms`);
    else if (!row.movedOn) lines.push(`    Live switches not tested: ${row.unavailable}`);
    for (const phase of row.phases ?? []) lines.push(`    ${phase.name}: ${read(summarize(phase.samples, phase.frames))}`);
  }
  lines.push('');
  if (!native) lines.push('Native VR comparison: the Native VR reference step did not run in this log, so the alpha-blend session is not compared.');
  else if (native.skipped) lines.push(`Native VR comparison: the Native VR reference was skipped, ${native.skipped}`);
  else {
    const base = pooled(native, 'vr');
    lines.push(`Native VR reference (${native.name}, ${native.through}, no live switching: ${native.unavailable}): ${read(base)}`);
    if (!base) lines.push('Native VR comparison: the reference gave no frame-time reading.');
    else for (const row of rows) {
      const vr = row.skipped ? null : pooled(row, 'vr'), mr = row.skipped ? null : pooled(row, 'mr');
      if (!vr) continue;
      const against = (name, s) => `${name} against native VR: p50 ${signed(s.p50 - base.p50, 'ms')}, p95 ${signed(s.p95 - base.p95, 'ms')}, missed frames ${signed((s.missedShare - base.missedShare) * 100, 'points')}, refresh ${s.refresh} against ${base.refresh} Hz`;
      lines.push(`  ${row.name}: ${against('VR', vr)}${mr ? `; ${against('MR', mr)}` : ''}`);
    }
  }
  const ran = rows.filter(r => !r.skipped && r.drawn).length, skipped = rows.filter(r => r.skipped);
  lines.push('', `Lanes measured: ${ran} of ${rows.length} begun.${skipped.length ? ` Skipped, not passed: ${skipped.map(r => r.name).join('; ')}.` : ''}`);
  return lines;
}
