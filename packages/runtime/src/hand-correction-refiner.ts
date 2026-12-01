import { refineHandStep, type RefinerState } from './hand-refiner.ts';
import type { HandCorrectionModule, CorrectionPoseHand, CorrectionCaptureInput } from './hand-correction.ts';

/** Capture-only experiment. SDK filtering and final length restoration remain downstream. */
const module: HandCorrectionModule = {
  filteringPolicy: 'pre-filter',
  create({ settings }) {
    const states = new Map<number, RefinerState>();
    const history = new Map<number, Map<number, number>>();
    const unavailable = (input: CorrectionCaptureInput) => ({ version: 1 as const, token: input.token, available: false as const, status: 'insufficient-measurements' as const });
    return {
      process(input) {
        const hands: CorrectionPoseHand[] = []; let status: 'converged' | 'stalled' | 'budget-exhausted' | 'insufficient-measurements' = 'converged';
        for (const hand of input.hands) {
          const result = refineHandStep({ joints: hand.keypoints, scores: hand.observations.map(o => o.score ?? 0), captureTimeMs: input.capturePageMs,
            handId: hand.id, handedness: hand.handedness === 0 ? 'left' : hand.handedness === 1 ? 'right' : 'unknown', sourceId: input.token.provider,
            epoch: input.token.epoch, geometryRevision: `${input.token.geometryGeneration}/${input.token.configurationGeneration}` }, states.get(hand.id) ?? null,
          { graceMs: 200, ...(typeof settings.maxIterations === 'number' ? { maxIterations: settings.maxIterations } : {}) });
          if (result.state) states.set(hand.id, result.state); else states.delete(hand.id);
          if (!result.available) return unavailable(input);
          const refs = history.get(hand.id) ?? new Map<number, number>(); history.set(hand.id, refs);
          refs.set(input.capturePageMs, input.token.sequence);
          for (const at of refs.keys()) if (input.capturePageMs - at > 400) refs.delete(at);
          const provenance = result.provenance.map((kind, j) => {
            const at = result.state.supportTimeMs[j], sequence = at === null ? undefined : refs.get(at);
            if (kind === 'held' && (at === null || sequence === undefined)) return null;
            return { kind: kind === 'held' ? 'held' as const : kind === 'observed' ? 'unchanged' as const : 'constrained' as const,
              reason: kind === 'held' ? 'insufficient-measurements' : 'refined', residualM: result.residualM[j],
              ...(kind === 'held' ? { heldFrom: { sequence: sequence!, capturePageMs: at! } } : {}) };
          });
          if (provenance.some(p => p === null)) return unavailable(input);
          // Refiner 'observed' is a diagnostic category, not a promise of bit-identical coordinates.
          const checkedProvenance = provenance.map((p, j) => ({ ...p!, kind: p!.kind === 'unchanged' && !result.joints[j].every((v, a) => v === hand.keypoints[j][a]) ? 'constrained' as const : p!.kind }));
          hands.push({ id: hand.id, handedness: hand.handedness, keypoints: [hand.keypoints[0], ...result.joints.slice(1)], provenance: checkedProvenance });
          if (result.status === 'insufficient-measurements' || status !== 'insufficient-measurements' && result.status === 'budget-exhausted' || status === 'converged') status = result.status;
        }
        return { version: 1, token: input.token, hands, status };
      },
      sample() { throw new Error('Pre-filter correction uses SDK sampling'); },
      reset({ handId }) { if (handId === undefined) { states.clear(); history.clear(); } else { states.delete(handId); history.delete(handId); } },
      dispose() { states.clear(); history.clear(); },
    };
  },
};
export default module;
