/** The declarations the Corrective skeleton's Layers card renders. Light on purpose: registering the module imports this, not the corrector. Defaults and limits repeat hand-correction-pose-settings.ts, which the lazy corrector owns; a test keeps them equal. */
import type { CorrectionSettingDeclaration } from './hand-correction-modules.ts';

export const POSE_CORRECTOR_SETTINGS_VERSION = 1;
const number = (key: string, label: string, def: number, min: number, max: number, step: number, hint: string): CorrectionSettingDeclaration =>
  ({ key, label, type: 'number', default: def, min, max, step, hint });
/** The card's controls, in the order they should be tuned: how steady, how fast, how far ahead, how strict. */
export const POSE_CORRECTOR_SETTING_DECLARATIONS: readonly CorrectionSettingDeclaration[] = Object.freeze([
  number('palmSteadiness', 'Palm steadiness (Hz)', 1.5, .2, 5, .1, 'Cutoff of the wrist and palm filters at rest. Lower is steadier but lags more.'),
  number('fingerSteadiness', 'Finger steadiness (Hz)', 1.5, .2, 5, .1, 'Cutoff of the finger bone filters at rest. Lower is steadier but lags more.'),
  number('responsiveness', 'Responsiveness', 1, 0, 3, .05, 'How fast the filters open up when the hand moves. 0 keeps every motion smoothed.'),
  number('predictionMs', 'Prediction (ms)', 50, 0, 50, 1, 'How far ahead of capture the shown hand is predicted, at most.'),
  number('boneLengthLock', 'Bone length lock', .75, 0, 1, .05, '1 uses only the learned bone lengths; 0 follows each frame\'s measured lengths.'),
  number('palmRigidity', 'Palm rigidity', .3, 0, 1, .05, '1 uses only the learned palm shape; 0 follows each frame\'s measured palm.'),
  number('fingerHinge', 'Finger hinge', .5, 0, 1, .05, 'How much sideways bend is removed from middle and end finger joints and the thumb tip.'),
  { key: 'outlierRejection', label: 'Outlier rejection', type: 'boolean', default: true,
    hint: 'Hold a joint that jumps away from the rest of the hand for a single frame.' },
]);

