import type { HostInfo } from './host.ts';
import type { HandObservationSink } from './hands.ts';
import type { Vec3 } from './protocol.ts';

// IDs refer to the real packed HANDS transport sequence, not a second hand stream.
const Stage = { Admit: 11, Draw: 12, Sample: 13, Anchor: 14, Direct: 15, DrawnWrist: 17, PoseWrist: 18 } as const;
type Stage = typeof Stage[keyof typeof Stage];
const MAX_DEPS = 16;
/** The host refuses a wrist further than this from the panel centre. */
const MAX_WRIST_M = 100;
let drawSequence = 0;

/** A hand as the timeline reads it: its wrist is `keypoints[0]`, the only joint it records. */
interface TimelineHand { id: number; keypoints: readonly Vec3[]; coasting?: boolean }

export function handTimeline(host: HostInfo | null) {
  const send = host?.handTimeline, deadline = host?.handTimelineDeadline;
  if (!host || typeof send !== 'function' || typeof deadline !== 'number' || !Number.isFinite(deadline)) return null;
  const now = () => host.hostNow();
  const emit = (stage: Stage, id: number, related: number, detail: number, at: number, end = 0) => {
    try { send(stage, id, related, detail, at, end); }
    catch { /* Optional timing cannot gate input or drawing. */ }
  };
  // A host built before wrist records ignores a call with a position.
  const wrists = (stage: Stage, id: number, at: number, end: number, hands: readonly TimelineHand[]) => {
    for (const hand of hands) {
      const wrist = hand.keypoints[0];
      if (!wrist || !wrist.every(v => Number.isFinite(v) && Math.abs(v) <= MAX_WRIST_M) || !(at >= 0) || !(end >= 0)) continue;
      try { send(stage, id, hand.id >>> 0, Number(!!hand.coasting), at, end, wrist[0], wrist[1], wrist[2]); }
      catch { /* Optional timing cannot gate input or drawing. */ }
    }
  };
  return {
    active: () => now() < deadline,
    /** `poses`, when given, adds each tracker hand's wrist at the pose's capture time on the host clock. */
    admit(seq: number, poses?: { captureTimeMs: number; hands: readonly TimelineHand[] }) {
      emit(Stage.Admit, seq, 0, 0, now());
      if (poses) wrists(Stage.PoseWrist, seq, poses.captureTimeMs, 0, poses.hands);
    },
    sample(targetPageMs: number | null, directEvidenceAvailable: boolean) {
      const id = ++drawSequence;
      // Bracket the renderer's native QPC call with page time. A slow or invalid
      // bracket cannot give a reliable target on the common host clock.
      const before = performance.now(), at = now(), after = performance.now();
      const uncertaintyUs = Math.ceil((after - before) * 500);
      const target = targetPageMs !== null && uncertaintyUs >= 0 && uncertaintyUs <= 1000 ? Math.max(at + targetPageMs - (before + after) / 2, 0) : 0;
      const anchors = new Map<number, boolean>(), previous = new Set<number>();
      let omitted = 0;
      const observe: HandObservationSink = (anchor, direct, recursive) => {
        if (anchors.has(anchor) || anchors.size < MAX_DEPS) anchors.set(anchor, recursive || (anchors.get(anchor) ?? false));
        else omitted++;
        if (direct && !previous.has(direct)) {
          if (previous.size < MAX_DEPS) previous.add(direct);
          else omitted++;
        }
      };
      return {
        observe: directEvidenceAvailable ? observe : undefined,
        drawBegin: now,
        /** `hands`, when given, adds each drawn hand's wrist with the draw's start and its display target. */
        drawn(start: number, hands?: readonly TimelineHand[]) {
          const end = now();
          emit(Stage.Sample, id, 0, Math.min(Math.max(uncertaintyUs, 0), 0xffffffff), at, target);
          for (const [seq, recursive] of anchors) emit(Stage.Anchor, id, seq, Number(recursive), at);
          for (const seq of previous) emit(Stage.Direct, id, seq, 0, at);
          emit(Stage.Draw, id, Number(directEvidenceAvailable), omitted, start, end);
          if (hands) wrists(Stage.DrawnWrist, id, start, target, hands);
        },
      };
    },
  };
}
