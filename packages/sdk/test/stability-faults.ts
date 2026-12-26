// Deterministic, independent corruption scenarios; untouched recordings remain the reference.
import type { HandsMessage, Vec3 } from '../src/protocol.ts';
import { BUILTIN_VARIANTS, clonePlain, distance, errors, finitePoint, groupTracks, pointAt, replayVariant, type PoseFrame } from './stability.ts';

export const FAULT_SETTINGS = { offsetM: 0.08, garbageM: 2, preRollMs: 100, recoveryToleranceM: 0.002, recoverySamples: 3, recoveryWindowMs: 500 };
export type FaultKind = 'fingertip' | 'joint-drop' | 'zero-score-garbage' | 'whole-finger' | 'whole-hand';
interface FaultBase { kind: FaultKind; duration: number; seed: number }
export interface ScheduledFault extends FaultBase {
  status: 'scheduled'; track: string; handId: number; joints: number[];
  startFrame: number; endFrame: number; clearFrame: number;
  startMs: number; lastFaultMs: number; clearMs: number; offset: Vec3;
}
export type FaultSchedule = ScheduledFault | (FaultBase & { status: 'skipped'; reason: string });

/** 32-bit integer arithmetic: identical sequence across machines. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}
export function faultSchedules(frames: HandsMessage[], seed = 12345, dropDurations = [1, 3, 10], leadMs = 30): FaultSchedule[] {
  const tracks = groupTracks(replayVariant(frames, BUILTIN_VARIANTS[0]));
  const random = seededRandom(seed);
  const requests: [FaultKind, number][] = [
    ...[1, 2, 3].map((n) => ['fingertip', n] as [FaultKind, number]),
    ...dropDurations.map((n) => ['joint-drop', n] as [FaultKind, number]),
    ...dropDurations.map((n) => ['zero-score-garbage', n] as [FaultKind, number]),
    ...[1, 2, 3].map((n) => ['whole-finger', n] as [FaultKind, number]), ['whole-hand', 1],
  ];
  return requests.map(([kind, duration]) => {
    const finger = Math.floor(random() * 5), base = 1 + finger * 4;
    const joints = kind === 'whole-hand' ? Array.from({ length: 21 }, (_, j) => j)
      : kind === 'whole-finger' ? [base, base + 1, base + 2, base + 3]
      : kind === 'fingertip' ? [base + 3] : [Math.floor(random() * 21)];
    const candidates: { track: string; index: number; frame: number }[] = [];
    for (const [track, samples] of tracks) for (let i = 1; i + duration < samples.length; i++) {
      const start = samples[i], clear = samples[i + duration], last = samples[samples.length - 1];
      if (start.t - samples[0].t < FAULT_SETTINGS.preRollMs || last.t - clear.t < FAULT_SETTINGS.recoveryWindowMs + leadMs) continue;
      // groupTracks guarantees consecutive identity/clock continuity; require clean target evidence.
      const end = samples.findIndex((s, k) => k >= i + duration && s.t >= clear.t + FAULT_SETTINGS.recoveryWindowMs + leadMs);
      if (end < 0 || !samples.slice(i - 1, end + 1).every((s) => joints.every((j) => s.hand.supported[j] && finitePoint(s.hand.keypoints[j])))) continue;
      candidates.push({ track, index: i, frame: start.frame });
    }
    const baseInfo = { kind, duration, seed };
    if (!candidates.length) return { ...baseInfo, status: 'skipped', reason: 'no contiguous supported window with 100 ms pre-roll and 500 ms recovery plus display lead' };
    const chosen = candidates[Math.floor(random() * candidates.length)], samples = tracks.get(chosen.track)!;
    // Uniform direction on a sphere, with fixed magnitude (not independent per-axis noise).
    const z = random() * 2 - 1, angle = random() * 2 * Math.PI, r = Math.sqrt(1 - z * z);
    const magnitude = kind === 'joint-drop' ? 0 : kind === 'zero-score-garbage' ? FAULT_SETTINGS.garbageM : FAULT_SETTINGS.offsetM;
    const offset: Vec3 = [r * Math.cos(angle) * magnitude, r * Math.sin(angle) * magnitude, z * magnitude];
    const first = samples[chosen.index], last = samples[chosen.index + duration - 1], clear = samples[chosen.index + duration];
    return { ...baseInfo, status: 'scheduled', track: chosen.track, handId: first.hand.id, joints,
      startFrame: first.frame, endFrame: last.frame, clearFrame: clear.frame,
      startMs: first.t, lastFaultMs: last.t, clearMs: clear.t, offset };
  });
}

export function injectFault(frames: HandsMessage[], event: ScheduledFault): HandsMessage[] {
  const out = clonePlain(frames);
  for (let i = event.startFrame; i <= event.endFrame; i++) {
    const h = out[i].hands.find((h) => h.id === event.handId);
    if (!h) throw new Error('fault schedule no longer matches recording');
    for (const j of event.joints) {
      h.keypoints[j] = h.keypoints[j].map((v, axis) => v + event.offset[axis]) as Vec3;
      if (event.kind === 'joint-drop' || event.kind === 'zero-score-garbage') h.scores[j] = 0;
    }
  }
  return out;
}

/** Coordinates are scored even when output support is false: garbage must not disappear from the metric. */
export function faultRecovery(reference: PoseFrame[], clean: PoseFrame[], faulted: PoseFrame[], event: ScheduledFault, leadMs = 30) {
  const track = groupTracks(reference).get(event.track) ?? [];
  const deadline = event.clearMs + FAULT_SETTINGS.recoveryWindowMs;
  const phase = () => ({ affected: [] as number[], all: [] as number[], excess: [] as number[], eligible: 0, missing: 0 });
  const during = phase(), after = phase();
  let consecutive = 0, firstGood: number | null = null, recoveryMs: number | null = null, lastGoodFrame = -1;
  let postEligible = 0;
  for (const o of track) {
    if (o.frame < event.startFrame || o.t > deadline) continue;
    const isAfter = o.frame >= event.clearFrame, bucket = isAfter ? after : during;
    const f = faulted[o.frame]?.hands.find((h) => h.id === event.handId && h.handedness === o.hand.handedness);
    const c = clean[o.frame]?.hands.find((h) => h.id === event.handId && h.handedness === o.hand.handedness);
    const deltas: number[] = [];
    for (let j = 0; j < 21; j++) {
      const truth = pointAt(track, o.t + leadMs, j);
      if (!truth) continue;
      bucket.eligible++;
      const p = f?.keypoints[j];
      if (!finitePoint(p)) { bucket.missing++; continue; }
      bucket.all.push(distance(p, truth));
      if (event.joints.includes(j)) {
        bucket.affected.push(distance(p, truth));
        const q = c?.keypoints[j];
        if (finitePoint(q)) { const d = distance(p, q); bucket.excess.push(d); deltas.push(d); }
      }
    }
    if (!isAfter) continue;
    postEligible++;
    const good = deltas.length === event.joints.length && deltas.every((d) => d <= FAULT_SETTINGS.recoveryToleranceM);
    if (!good || lastGoodFrame !== o.frame - 1) { consecutive = 0; firstGood = null; }
    if (good) {
      if (consecutive === 0) firstGood = o.t;
      consecutive++; lastGoodFrame = o.frame;
      if (consecutive >= FAULT_SETTINGS.recoverySamples && recoveryMs === null) recoveryMs = firstGood! - event.clearMs;
    }
  }
  const summarize = (p: ReturnType<typeof phase>) => ({ affected: errors(p.affected), all: errors(p.all), excess: errors(p.excess), eligibleJointSamples: p.eligible, missingJointSamples: p.missing });
  const horizonComplete = (track.at(-1)?.t ?? -Infinity) >= deadline + leadMs;
  return { during: summarize(during), after: summarize(after), postEligible,
    recovery: { status: recoveryMs !== null ? 'recovered' : horizonComplete ? 'unrecovered' : 'censored', ms: recoveryMs } };
}
