import { gateHandStep, jointGateCaptureFrame, type JointGateState } from './hand-joint-gate.ts';
import { captureJoints, poseJoints, poseStep, hasPalmSupport, type PoseState, type V3 } from './hand-correction-kernel.ts';
import { poseCorrectorSettings, type PoseCorrectorSettings } from './hand-correction-pose-settings.ts';
import { drawnBeforeArrival, glideDurationMs, glideLeft, glideOffsets } from './hand-glide.ts';
import { DEFAULT_DISPLAY_LEAD_MS, displayLeadShiftMs } from './display-lead.ts';
import { Gauge, type CorrectionReadouts } from './hand-correction-readouts.ts';
import { MAX_PLAUSIBLE_DELAY_MS, NOMINAL_INTERVAL_MS, PREDICTION_CEILING_MS, TIMING_SMOOTHING, predictionLeadMs, predictionWindow } from './hand-prediction-window.ts';
import type { HandCorrectionModule, CorrectionJointProvenance, CorrectionPoseHand, CorrectionCaptureInput, CorrectionSampleOutput } from './hand-correction.ts';

/** A hand that loses its palm is held for this long before it is shown as tracked. */
const HOLD_GRACE_MS = 250;
/** Captures further apart than this are not consecutive poses of one movement: the next pose shows at once, ms. */
const MAX_INTERVAL_MS = 100;
/** The hand filter's own floor for the late-pose window, ms: at 60 fps it keeps the look-ahead of the old fixed limit. */
const MIN_WINDOW_MS = 50;

interface HandRecord {
  pose: PoseState | null;
  gate: JointGateState | null;
  /** The last capture that measured the palm, which a held hand's joints refer to. */
  posed: { sequence: number; capturePageMs: number; supported: readonly boolean[] } | null;
  /** Set while held: the tracked wrist the stale pose is moved onto. */
  heldWrist: V3 | null;
  keypoints: readonly (readonly number[])[];
  provenance: readonly CorrectionJointProvenance[];
  /** Measured time between captures, ms; null until two consecutive poses. */
  intervalMs: number | null;
  /** The predicted joints the newest sample drew, its sample time and the page time of its draw. */
  drawn: { joints: V3[]; atMs: number; drawPageMs: number; leadMs: number } | null;
  /** The smoothed capture-to-arrival delay, ms; null until one is measured. */
  delayMs: number | null;
  /** What the newest pose glides from: per joint offsets added to its prediction, fading out from `startMs` over `durationMs`. */
  glide: { offsets: V3[]; startMs: number; durationMs: number } | null;
  gauge: Gauge;
}
const point = (p: readonly number[]): [number, number, number] => [p[0], p[1], p[2]];
/**
 * How far ahead of capture a pose is drawn when shown at `sampleMs`, the time the frame lights the panel: up to the draw
 * (`leadMs` earlier) in full, plus Prediction's share of the lead. The kernel limits it to what the estimate is certain of.
 */
const lookAheadMs = (sampleMs: number, captureMs: number, leadMs: number, s: PoseCorrectorSettings): number =>
  Math.max(sampleMs - captureMs - leadMs * (1 - s.prediction / 100), 0);
/**
 * How far past capture a moving hand is carried whatever its uncertainty, ms: the hand filter's late-pose window (kept up
 * until the next pose is half an interval overdue, then faded out), so tracking at 30 or 26 fps does not stop the hand
 * between poses and a late pose slows it as before.
 */
const keepUpMs = (rec: Pick<HandRecord, 'delayMs' | 'intervalMs'>, lateMs: number, shiftMs: number): number =>
  predictionLeadMs(lateMs, predictionWindow(MIN_WINDOW_MS, PREDICTION_CEILING_MS, rec.delayMs ?? 0, rec.intervalMs ?? NOMINAL_INTERVAL_MS, shiftMs));
/** The smoothed capture-to-arrival delay, as the hand filter measures it; a delay that is no measurement is skipped. */
const noteDelay = (rec: HandRecord, input: CorrectionCaptureInput): void => {
  const delay = input.arrivalPageMs - input.capturePageMs;
  if (delay >= 0 && delay <= MAX_PLAUSIBLE_DELAY_MS) rec.delayMs = rec.delayMs === null ? delay : rec.delayMs + TIMING_SMOOTHING * (delay - rec.delayMs);
};

/** Pose-space corrector that owns smoothing and prediction. Settings can change at any time through configure(). */
const module: HandCorrectionModule = {
  filteringPolicy: 'owns-smoothing',
  create({ settings: initial }) {
    let settings = poseCorrectorSettings(initial);
    const hands = new Map<number, HandRecord>();
    let last: CorrectionCaptureInput | null = null;
    let posedId: number | null = null;
    const record = (id: number): HandRecord => {
      let h = hands.get(id);
      if (!h) { h = { pose: null, gate: null, posed: null, heldWrist: null, keypoints: [], provenance: [], intervalMs: null, drawn: null, glide: null, gauge: new Gauge(), delayMs: null }; hands.set(id, h); }
      return h;
    };
    const unavailable = (input: CorrectionCaptureInput) => ({ version: 1 as const, token: input.token, available: false as const, status: 'insufficient-measurements' as const });
    return {
      configure(next) { settings = poseCorrectorSettings(next); },
      process(input) {
        last = input;
        const out: CorrectionPoseHand[] = []; let usable = 0;
        input.hands.forEach((hand, index) => {
          const rec = record(hand.id), s = settings;
          const mask = hand.observations.map(o => o.supported === true);
          let joints: readonly (readonly [number, number, number])[] = hand.keypoints, supported = mask;
          let heldFrom: readonly ({ sequence: number; capturePageMs: number } | null)[] | null = null, accepted: readonly boolean[] | null = null;
          if (s.outlierRejection) {
            try {
              const gated = gateHandStep(jointGateCaptureFrame(input, index), rec.gate);
              if (gated.state) rec.gate = gated.state;
              if (gated.available) { joints = gated.joints as typeof joints; supported = gated.joints.map(() => true); heldFrom = gated.heldFrom; accepted = gated.accepted; }
              else if (!gated.state) rec.gate = null;
            } catch { rec.gate = null; }
          } else rec.gate = null;
          const previous = rec.pose && !rec.heldWrist ? rec.pose : null, captured = previous && poseJoints(previous, 0, s);
          const next = poseStep({ joints, supported, scores: hand.observations.map(o => o.score), timeMs: input.capturePageMs }, rec.pose, s);
          const wrist = point(hand.keypoints[0]);
          let keypoints: V3[], provenance: CorrectionJointProvenance[];
          rec.glide = null;
          if (next) {
            noteDelay(rec, input);
            const gap = previous ? input.capturePageMs - previous.timeMs : NaN;
            if (gap > 0 && gap <= MAX_INTERVAL_MS) rec.intervalMs = rec.intervalMs === null ? gap : rec.intervalMs + TIMING_SMOOTHING * (gap - rec.intervalMs);
            else rec.intervalMs = null;
            const drawn = rec.drawn;
            if (captured && drawn && rec.intervalMs !== null && drawnBeforeArrival(drawn.drawPageMs, input.arrivalPageMs, rec.intervalMs)) {
              const now = poseJoints(next, lookAheadMs(drawn.atMs, next.timeMs, drawn.leadMs, s), s, keepUpMs(rec, drawn.atMs - next.timeMs, drawn.leadMs - DEFAULT_DISPLAY_LEAD_MS));
              rec.glide = { offsets: glideOffsets(drawn.joints, now, poseJoints(next, 0, s), captured), startMs: drawn.atMs, durationMs: glideDurationMs(rec.intervalMs) };
            }
            rec.pose = next; rec.heldWrist = null;
            rec.gauge.pose(input.capturePageMs, wrist); posedId = hand.id;
            rec.posed = { sequence: input.token.sequence, capturePageMs: input.capturePageMs, supported: mask };
            keypoints = captureJoints(next, wrist, s);
            provenance = keypoints.map((p, j): CorrectionJointProvenance => {
              if (j === 0) return { kind: 'unchanged', reason: 'tracked-wrist', residualM: 0 };
              const ref = heldFrom?.[j];
              if (accepted && !accepted[j] && ref) return { kind: 'held', reason: 'outlier-held', residualM: null, heldFrom: ref };
              if (!mask[j]) return { kind: 'inferred', reason: 'unsupported-joint', residualM: null };
              const residual = Math.hypot(p[0] - hand.keypoints[j][0], p[1] - hand.keypoints[j][1], p[2] - hand.keypoints[j][2]);
              return { kind: residual === 0 ? 'unchanged' : 'constrained', reason: 'pose-constrained', residualM: residual };
            });
            usable++;
          } else if (rec.pose && rec.posed && mask[0] && !hasPalmSupport(mask) && input.capturePageMs - rec.posed.capturePageMs <= HOLD_GRACE_MS && input.capturePageMs > rec.posed.capturePageMs) {
            const at = rec.posed, base = poseJoints(rec.pose, 0, s);
            rec.heldWrist = wrist;
            keypoints = base.map(p => [p[0] + wrist[0] - base[0][0], p[1] + wrist[1] - base[0][1], p[2] + wrist[2] - base[0][2]] as V3);
            provenance = keypoints.map((_, j): CorrectionJointProvenance => j === 0 ? { kind: 'unchanged', reason: 'tracked-wrist', residualM: 0 }
              : at.supported[j] ? { kind: 'held', reason: 'palm-unsupported', residualM: null, heldFrom: { sequence: at.sequence, capturePageMs: at.capturePageMs } }
                : { kind: 'inferred', reason: 'palm-unsupported', residualM: null });
            usable++;
          } else {
            // No palm now and nothing recent enough to hold: this hand is shown as the tracker reports it.
            rec.pose = null; rec.posed = null; rec.heldWrist = null; rec.intervalMs = null;
            keypoints = hand.keypoints.map(point);
            provenance = keypoints.map(() => ({ kind: 'unchanged' as const, reason: 'not-corrected', residualM: 0 }));
          }
          rec.keypoints = keypoints; rec.provenance = provenance;
          out.push({ id: hand.id, handedness: hand.handedness, keypoints, provenance });
        });
        for (const id of [...hands.keys()]) if (!input.hands.some(h => h.id === id)) hands.delete(id);
        return usable ? { version: 1, token: input.token, hands: out, status: 'converged' } : unavailable(input);
      },
      sample({ token, samplePageMs, displayLeadMs }): CorrectionSampleOutput {
        if (!last) throw new Error('No capture to sample');
        const s = settings;
        // The draw's own time, which the glide compares with the next pose's arrival, lies this far before the display time.
        const shift = displayLeadShiftMs(displayLeadMs);
        return { version: 1, token, samplePageMs, status: 'converged', hands: last.hands.map(hand => {
          const rec = hands.get(hand.id);
          if (!rec) throw new Error('Unknown hand');
          rec.drawn = null;
          if (!rec.pose || rec.heldWrist) return { id: hand.id, handedness: hand.handedness, keypoints: rec.keypoints.map(point), provenance: rec.provenance };
          const lead = DEFAULT_DISPLAY_LEAD_MS + shift;
          const joints = poseJoints(rec.pose, lookAheadMs(samplePageMs, rec.pose.timeMs, lead, s), s, keepUpMs(rec, samplePageMs - rec.pose.timeMs, shift)), glide = rec.glide;
          const left = glide ? glideLeft(samplePageMs, glide.startMs, glide.durationMs) : 0;
          if (left > 0) joints.forEach((p, j) => { const g = glide!.offsets[j]; p[0] += g[0] * left; p[1] += g[1] * left; p[2] += g[2] * left; });
          rec.gauge.draw(samplePageMs, joints[0] as V3);
          rec.drawn = { joints, atMs: samplePageMs, drawPageMs: samplePageMs - shift, leadMs: lead };
          return { id: hand.id, handedness: hand.handedness, keypoints: joints.map(point), provenance: rec.provenance };
        }) };
      },
      readouts(): CorrectionReadouts | null {
        // With two hands tracked, the one whose pose arrived last.
        return (posedId === null ? null : hands.get(posedId)?.gauge.read()) ?? null;
      },
      reset({ handId }) { if (handId === undefined) { hands.clear(); last = null; } else hands.delete(handId); },
      dispose() { hands.clear(); last = null; },
    };
  },
};
export default module;
