import { HandConstraintSolver } from './hand-constraints-solver.ts';
import { constraintsSettings } from './hand-constraints-settings.ts';
import type { HandCorrectionModule, CorrectionJointProvenance, CorrectionPoseHand, CorrectionCaptureInput, CorrectionSampleOutput, CorrectionQuaternion, CorrectionPoint } from './hand-correction.ts';

/**
 * Constraints layer: joint limits and hinge axes on the final joints. It declares post-filter, so the ingress hands it
 * the joints after the SDK filter (or after Smoothing) at capture, and the shown joints at every display sample.
 * The wrist, the knuckles and the thumb's base are the palm and never move; the rest of each finger is rebuilt from
 * solved angles at the incoming bone lengths. A finger with an unmeasured joint and a hand without a measured palm
 * keep their incoming joints.
 */
const module: HandCorrectionModule = {
  filteringPolicy: 'post-filter',
  create({ settings: initial }) {
    let settings = constraintsSettings(initial);
    const solver = new HandConstraintSolver();
    /** Which joints the last capture measured, so a display sample of the same hand does not rebuild a joint the tracker never saw. */
    const measured = new Map<number, readonly boolean[]>();
    const solveHand = (id: number, handedness: -1 | 0 | 1, keypoints: readonly CorrectionPoint[], supported: readonly boolean[] | undefined): CorrectionPoseHand => {
      // The palm frame needs one chirality; guessing it for a left hand bends a curled finger as if it were hyperextended, so a hand with no reported side is left as measured.
      if (handedness === -1) return { id, handedness, keypoints, provenance: keypoints.map(() => ({ kind: 'unchanged', reason: 'handedness-unknown', residualM: 0 })) };
      const result = solver.solve(keypoints, handedness !== 0, supported ?? Array(21).fill(true), settings);
      if (!result) return { id, handedness, keypoints, provenance: keypoints.map(() => ({ kind: 'unchanged', reason: 'palm-unmeasured', residualM: 0 })) };
      const { positions, rotations, solved, thumbRestFrame } = result;
      const out: CorrectionPoint[] = [], provenance: CorrectionJointProvenance[] = [], rotation: CorrectionQuaternion[] = [];
      for (let j = 0; j < 21; j++) {
        if (solved[j]) {
          const p: CorrectionPoint = [positions[3 * j], positions[3 * j + 1], positions[3 * j + 2]], q = keypoints[j];
          out.push(p); provenance.push({ kind: 'constrained', reason: 'joint-limits', residualM: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) });
        } else { out.push(keypoints[j]); provenance.push({ kind: 'unchanged', reason: j === 0 || j === 1 || j % 4 === 1 ? 'palm' : 'not-constrained', residualM: 0 }); }
        rotation.push([rotations[4 * j], rotations[4 * j + 1], rotations[4 * j + 2], rotations[4 * j + 3]]);
      }
      // A shown pose without capture support can retain legacy rotations but cannot claim a measured thumb solution.
      return { id, handedness, keypoints: out, provenance, rotations: rotation, ...(supported && thumbRestFrame ? { thumbRestFrame } : {}) };
    };
    return {
      configure(next) { settings = constraintsSettings(next); },
      process(input: CorrectionCaptureInput) {
        const hands = input.hands.map(hand => {
          const supported = hand.observations.map(o => o.supported === true);
          measured.set(hand.id, supported);
          return solveHand(hand.id, hand.handedness, hand.keypoints, supported);
        });
        return { version: 1, token: input.token, hands, status: 'converged' };
      },
      sample({ token, samplePageMs, hands }): CorrectionSampleOutput {
        if (!hands) throw new Error('Constraints needs the shown joints');
        return { version: 1, token, samplePageMs, status: 'converged', hands: hands.map(h => solveHand(h.id, h.handedness, h.keypoints, measured.get(h.id))) };
      },
      reset({ handId }) { if (handId === undefined) measured.clear(); else measured.delete(handId); },
      dispose() { measured.clear(); },
    };
  },
};
export default module;
