/** Shared offline metrics for the explicit motion benches; no production telemetry. */
export interface MotionRow {
  at: number; id: number; shown: boolean; ageMs: number | null; residualM: number | null;
  attachmentErrorM: number | null; workerOmitted: boolean; reason: string | null;
}
export function percentiles(samples: number[]) {
  const s = [...samples].sort((a, b) => a - b);
  return { p50: s[Math.min(s.length - 1, Math.floor(s.length * .50))] ?? null,
    p95: s[Math.min(s.length - 1, Math.floor(s.length * .95))] ?? null,
    p99: s[Math.min(s.length - 1, Math.floor(s.length * .99))] ?? null, max: s.at(-1) ?? null };
}
/** These reasons classify client loss; worker omission is deliberately an independent axis. */
export function rejectionReason(age: number | null, residual: number | null, maxAge: number, maxResidual: number) {
  if (age === null) return 'no-geometry';
  if (residual === null || age < 0) return 'unsafe';
  const old = age > maxAge, far = residual > maxResidual;
  return old && far ? 'age-and-residual' : old ? 'age-only' : far ? 'residual-only' : 'hysteresis-or-transport';
}
export function summarizeMotion(rows: MotionRow[]) {
  const unavailable = rows.filter(r => !r.shown), visible = rows.filter(r => r.shown);
  const reasons = Object.fromEntries(['no-geometry', 'age-only', 'residual-only', 'age-and-residual', 'unsafe', 'hysteresis-or-transport'].map(reason => [reason, unavailable.filter(r => r.reason === reason).length / rows.length]));
  let transitions = 0, longestDropoutMs = 0;
  const last = new Map<number, MotionRow>(), start = new Map<number, number>();
  for (const row of rows) {
    const previous = last.get(row.id);
    if (previous && previous.shown !== row.shown) transitions++;
    if (!row.shown) { if (!start.has(row.id)) start.set(row.id, row.at); longestDropoutMs = Math.max(longestDropoutMs, row.at - start.get(row.id)!); }
    else { if (start.has(row.id)) longestDropoutMs = Math.max(longestDropoutMs, row.at - start.get(row.id)!); start.delete(row.id); }
    last.set(row.id, row);
  }
  return { samples: rows.length, unavailableFraction: unavailable.length / rows.length, reasons,
    workerOmittedRenderFraction: rows.filter(r => r.workerOmitted).length / rows.length,
    unavailableWithWorkerOmissionFraction: unavailable.filter(r => r.workerOmitted).length / rows.length,
    visibleAgeMs: percentiles(visible.flatMap(r => r.ageMs === null ? [] : [r.ageMs])),
    visibleResidualMm: percentiles(visible.flatMap(r => r.residualM === null ? [] : [r.residualM * 1000])),
    wristAttachmentMm: percentiles(visible.flatMap(r => r.attachmentErrorM === null ? [] : [r.attachmentErrorM * 1000])), transitions, longestDropoutMs };
}
export type TimingProfile = 'light' | 'heavy' | 'slow-stress';
/** Heavy is a target round trip, not pure solver compute; slow-stress is an assumption, not measured accelerator performance. */
export function workerDelay(sequence: number, profile: TimingProfile) {
  if (profile === 'light') return sequence % 100 === 0 ? 8 : 1;
  if (profile === 'slow-stress') return sequence % 100 === 0 ? 140 : [30, 45, 60, 40, 70, 50, 55][sequence % 7];
  return sequence % 100 === 0 ? 23 : [0, 1, 2, 1, 3, 6, 1][sequence % 7];
}
export function omitHand(sequence: number, id: number, mode: string) {
  // Independent single skips plus a 350-ms-class burst at ordinary cadence; continuous omission is a separate stall fixture.
  return mode === 'all' || mode === 'mixed' && (sequence % (id === 1 ? 7 : 11) === 0 || (sequence + id * 13) % 120 < 12);
}
