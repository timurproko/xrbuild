/** Offline comparison of Smoothing through the same stage the app runs. Not plugin activation. */
import pose from '@app/runtime/hand-correction-pose';
import { HandCorrectionStage } from '@app/runtime/hand-correction-stage';
import type { HandsMessage } from '../src/protocol.ts';
import type { Variant } from './stability.ts';

/** The rig recording holds tracker scores up to 1.04, which the stage's capture contract refuses; three refusals latch Smoothing off and the rest of the stream is the raw skeleton. Clamped here so the bench measures the filter, until the stage accepts such scores. */
const clampScores = (frame: HandsMessage): HandsMessage => ({ ...frame, hands: frame.hands.map(h => ({ ...h, scores: h.scores.map(v => Math.min(1, Math.max(0, v))) })) });

export interface PoseVariantState { stage: HandCorrectionStage; clock: { now: number } }
/**
 * One variant is one settings object. Each replay run gets its own stage; the run's clock is the capture clock, so the
 * stage's cost budget never trips on a slow machine and results stay deterministic.
 */
export function makePoseVariant(name: string, settings: Record<string, boolean | number | string> = {}): Variant<PoseVariantState> {
  return { name, sdk: false, configuration: { module: 'core/experimental-refiner', settings }, correction: {
    initialState: () => ({ stage: new HandCorrectionStage(pose, settings, () => {}, () => 0), clock: { now: 0 } }),
    step: (frame, state) => {
      const out = state.stage.process(clampScores(frame), frame.captureTimeMs, { provider: 'offline-recording', epoch: '1', sequence: frame.seq }, 0, 0);
      return { frame: out === false ? frame : out, state };
    },
    display: (state, frame, leadMs): HandsMessage => state.stage.sample(frame.captureTimeMs + leadMs) ?? frame,
  } };
}
export const variants: Variant<any>[] = [
  makePoseVariant('smoothing'),
  makePoseVariant('smoothing, prediction 0', { prediction: 0 }),
];
