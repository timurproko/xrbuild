import type { HostInfo } from './host.ts';
import type { HandObservationSink } from './hands.ts';

// IDs refer to the real packed HANDS transport sequence, not a second hand stream.
const Stage = { Admit: 11, Draw: 12, Sample: 13, Anchor: 14, Direct: 15 } as const;
type Stage = typeof Stage[keyof typeof Stage];
const MAX_DEPS = 16;
let drawSequence = 0;

export function handTimeline(host: HostInfo | null) {
  const send = host?.handTimeline, deadline = host?.handTimelineDeadline;
  if (!host || typeof send !== 'function' || typeof deadline !== 'number' || !Number.isFinite(deadline)) return null;
  const now = () => host.hostNow();
  const emit = (stage: Stage, id: number, related: number, detail: number, at: number, end = 0) => {
    try { send(stage, id, related, detail, at, end); }
    catch { /* Optional timing cannot gate input or drawing. */ }
  };
  return {
    active: () => now() < deadline,
    admit(seq: number) { emit(Stage.Admit, seq, 0, 0, now()); },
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
        drawn(start: number) {
          const end = now();
          emit(Stage.Sample, id, 0, Math.min(Math.max(uncertaintyUs, 0), 0xffffffff), at, target);
          for (const [seq, recursive] of anchors) emit(Stage.Anchor, id, seq, Number(recursive), at);
          for (const seq of previous) emit(Stage.Direct, id, seq, 0, at);
          emit(Stage.Draw, id, Number(directEvidenceAvailable), omitted, start, end);
        },
      };
    },
  };
}
