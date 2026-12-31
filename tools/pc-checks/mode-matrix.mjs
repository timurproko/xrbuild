// The Headset VR and MR lane matrix (docs/pc-checks.md): the lanes, and the log lines read from what each lane measured.

const LINKS = [['cable', 'Cable'], ['wifi', 'Wi-Fi']];
const ENTRIES = [['xr', 'runtime', 'XR Build Dev'], ['meta', 'manual', 'Meta Browser (manual)']];
const SERVERS = [['dev', 'Dev server'], ['built', 'Built']];

/** Every link, entry and server the Run offers, each one step of the test. */
export const MODE_LANES = LINKS.flatMap(([connection, link]) => ENTRIES.flatMap(([key, entry, lane]) => SERVERS.map(([server, serverName]) => (
  { id: `${connection}-${key}-${server}`, connection, entry, server, name: `${link} · ${lane} · ${serverName}`, lane: entry === 'runtime' ? 'XR Build Dev' : 'Meta Browser' }))));

/** The step that starts a page that keeps VR native, to say what the alpha-blend session costs. */
export const NATIVE_STEP = { id: 'native', name: 'Native VR reference' };

// Refresh rates a Quest offers; the page cannot read the session's own, so the closest one to the page's top rate stands for it.
const QUEST_RATES = [60, 72, 80, 90, 120];

const nearestRank = (sorted, p) => sorted[Math.max(0, Math.ceil(p / 100 * sorted.length) - 1)];
const ms = x => `${x.toFixed(1)} ms`;
const signed = (x, unit, digits = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(digits)} ${unit}`;

/**
 * One appearance's per-second readings, [{ pageFps, frameMs }], as frame-time percentiles, the refresh rate they point to, and the
 * frames missed against it. Each reading is the page's median frame time and its rate over one second, so a percentile is
 * of seconds, not of single frames. Null when no second carried both.
 */
export function summarize(samples) {
  const seen = samples.filter(s => Number.isFinite(s.pageFps) && Number.isFinite(s.frameMs) && s.frameMs > 0);
  if (!seen.length) return null;
  const frames = seen.map(s => s.frameMs).sort((a, b) => a - b), rates = seen.map(s => s.pageFps).sort((a, b) => a - b);
  const top = nearestRank(rates, 90), refresh = QUEST_RATES.reduce((best, rate) => Math.abs(rate - top) < Math.abs(best - top) ? rate : best);
  const missed = Math.round(seen.reduce((sum, s) => sum + Math.max(0, refresh - s.pageFps), 0));
  return { seconds: seen.length, p50: nearestRank(frames, 50), p95: nearestRank(frames, 95), p99: nearestRank(frames, 99), pageFps: nearestRank(rates, 50), refresh, missed,
    missedShare: missed / (refresh * seen.length), slowSeconds: seen.filter(s => s.frameMs > 1.5 * 1000 / refresh).length };
}

const read = s => s ? `frame time p50 ${ms(s.p50)} / p95 ${ms(s.p95)} / p99 ${ms(s.p99)}, refresh ${s.refresh} Hz (page ${s.pageFps.toFixed(1)} fps median), `
  + `missed frames ${s.missed} (${(s.missedShare * 100).toFixed(1)}% of ${s.refresh * s.seconds}), ${s.slowSeconds} of ${s.seconds} s over 1.5 frame intervals` : 'no frame-time reading';

const pooled = (row, mode) => (row.phases ?? []).filter(p => p.mode === mode).flatMap(p => p.samples);

/**
 * The lane lines of one log. `rows` holds a result per lane the run began, skipped or measured, in the order begun; `native` is the
 * native-VR reference's result when its step ran. A lane the Quest could not run is named with its reason, never counted as a pass.
 */
export function matrixResults(rows, native = null) {
  const lines = ['Headset VR and MR lanes (each starts in saved VR, switches to MR and back by itself and leaves the app\'s settings as it found them;',
    'frame times are the page\'s per-second readings, so a percentile is of seconds, not single frames):'];
  for (const row of rows) {
    if (row.skipped) { lines.push(`  ${row.name}: skipped, ${row.skipped}`); continue; }
    if (row.movedOn) lines.push(`  ${row.name}: moved on by the person, so this is not a measured result.`);
    if (!row.drawn) { lines.push(`  ${row.name}: no immersive frame was drawn`); continue; }
    const through = row.through === row.lane ? '' : ` (asked for ${row.lane}, started through ${row.through})`;
    lines.push(`  ${row.name}: ${row.through}${through}${row.fellBack ? ', MR was not available and fell back to VR' : ''}${row.stillRunning ? '' : ', but the run had ended when it was read'}`);
    if (row.switches?.length) for (const change of row.switches) lines.push(`    Live switch to ${change.mode.toUpperCase()}: confirmed in ${change.elapsedMs} ms`);
    else if (!row.movedOn) lines.push(`    Live switches not tested: ${row.unavailable}`);
    for (const phase of row.phases ?? []) lines.push(`    ${phase.name}: ${read(summarize(phase.samples))}`);
  }
  lines.push('');
  if (!native) lines.push('Native VR comparison: the Native VR reference step did not run in this log, so the alpha-blend session is not compared.');
  else if (native.skipped) lines.push(`Native VR comparison: the Native VR reference was skipped, ${native.skipped}`);
  else {
    const base = summarize(pooled(native, 'vr'));
    lines.push(`Native VR reference (${native.name}, ${native.through}, no live switching: ${native.unavailable}): ${read(base)}`);
    if (!base) lines.push('Native VR comparison: the reference gave no frame-time reading.');
    else for (const row of rows) {
      const vr = row.skipped ? null : summarize(pooled(row, 'vr')), mr = row.skipped ? null : summarize(pooled(row, 'mr'));
      if (!vr) continue;
      const against = (name, s) => `${name} against native VR: p50 ${signed(s.p50 - base.p50, 'ms')}, p95 ${signed(s.p95 - base.p95, 'ms')}, missed frames ${signed((s.missedShare - base.missedShare) * 100, 'points')}, refresh ${s.refresh} against ${base.refresh} Hz`;
      lines.push(`  ${row.name}: ${against('VR', vr)}${mr ? `; ${against('MR', mr)}` : ''}`);
    }
  }
  const ran = rows.filter(r => !r.skipped && r.drawn).length, skipped = rows.filter(r => r.skipped);
  lines.push('', `Lanes measured: ${ran} of ${rows.length} begun.${skipped.length ? ` Skipped, not passed: ${skipped.map(r => r.name).join('; ')}.` : ''}`);
  return lines;
}
