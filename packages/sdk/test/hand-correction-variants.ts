/** Offline comparison of the Corrective skeleton through the same stage the app runs. Not plugin activation. */
import pose from '@app/runtime/hand-correction-pose';
import { HandCorrectionStage } from '@app/runtime/hand-correction-stage';
import type { HandsMessage } from '../src/protocol.ts';
import type { Variant } from './stability.ts';

export interface PoseVariantState { stage: HandCorrectionStage; clock: { now: number } }
/**
 * One variant is one settings object. Each replay run gets its own stage; the run's clock is the capture clock, so the
 * stage's cost budget never trips on a slow machine and results stay deterministic.
 */
export function makePoseVariant(name: string, settings: Record<string, boolean | number | string> = {}): Variant<PoseVariantState> {
  return { name, sdk: false, configuration: { module: 'core/experimental-refiner', settings }, correction: {
    initialState: () => ({ stage: new HandCorrectionStage(pose, settings, () => {}, () => 0), clock: { now: 0 } }),
    step: (frame, state) => {
      const out = state.stage.process(frame, frame.captureTimeMs, { provider: 'offline-recording', epoch: '1', sequence: frame.seq }, 0, 0);
      return { frame: out === false ? frame : out, state };
    },
    display: (state, frame, leadMs): HandsMessage => state.stage.sample(frame.captureTimeMs + leadMs) ?? frame,
  } };
}
export const variants: Variant<any>[] = [
  makePoseVariant('corrective skeleton'),
  makePoseVariant('corrective skeleton, hinge 0', { fingerHinge: 0 }),
  makePoseVariant('corrective skeleton, no prediction', { predictionMs: 0 }),
];
