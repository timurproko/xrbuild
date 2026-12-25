/** The declarations Smoothing's Layers card renders. Light on purpose: registering the module imports this, not the corrector. Defaults and limits repeat hand-correction-pose-settings.ts, which the lazy corrector owns; a test keeps them equal. */
import type { CorrectionSettingDeclaration } from './hand-correction-modules.ts';

/** Version 2 moved Finger hinge to the Constraints layer; version 3 replaced the two steadiness cutoffs and the prediction milliseconds with the estimator's Steadiness and Prediction share. hand-correction-modules.ts migrates older saved choices. */
export const POSE_CORRECTOR_SETTINGS_VERSION = 3;
const number = (key: string, label: string, def: number, min: number, max: number, step: number, hint: string): CorrectionSettingDeclaration =>
  ({ key, label, type: 'number', default: def, min, max, step, hint });
/** The card's controls, in the order they should be tuned: how steady, how fast, how far ahead, how strict. */
export const POSE_CORRECTOR_SETTING_DECLARATIONS: readonly CorrectionSettingDeclaration[] = Object.freeze([
  number('steadiness', 'Steadiness', 1, .25, 4, .05, 'How much of the tracker\'s noise is assumed, as a multiple of what was measured. Higher holds the hand steadier and lags more.'),
  number('responsiveness', 'Responsiveness', 1, .25, 4, .05, 'How quickly the filter follows a change in the hand\'s speed. Higher follows sooner and lets more noise through.'),
  number('prediction', 'Prediction (%)', 100, 0, 100, 5, 'Share of the display delay (from drawing a frame to it lighting the panel) that the hand is predicted ahead. 0 draws the hand where it was when the frame was drawn; 100 where it will be when the frame lights the panel. Prediction never reaches further than the estimate is certain.'),
  number('boneLengthLock', 'Bone length lock', .75, 0, 1, .05, '1 uses only the learned bone lengths; 0 follows each frame\'s measured lengths.'),
  number('palmRigidity', 'Palm rigidity', .3, 0, 1, .05, '1 uses only the learned palm shape; 0 follows each frame\'s measured palm.'),
  { key: 'outlierRejection', label: 'Outlier rejection', type: 'boolean', default: true,
    hint: 'Hold a joint that jumps away from the rest of the hand for a single frame.' },
]);


export const CONSTRAINTS_SETTINGS_VERSION = 1;
/** The declarations Constraints' Layers card renders. Defaults and limits repeat hand-constraints-settings.ts, which the lazy layer owns; a test keeps them equal. */
export const CONSTRAINTS_SETTING_DECLARATIONS: readonly CorrectionSettingDeclaration[] = Object.freeze([
  number('fingerHinge', 'Finger hinge', 1, 0, 1, .05, 'How much sideways bend is removed from the middle and end finger joints. 1 bends them as hinges only.'),
  { key: 'jointLimits', label: 'Joint limits', type: 'boolean', default: true, hint: 'Keep every finger joint inside the range a real finger can bend.' },
  number('spreadLimit', 'Spread limit (deg)', 20, 10, 30, 1, 'How far a knuckle may swing sideways. The limit halves as the finger bends to 90 degrees.'),
  number('dipFollowsPip', 'DIP follows PIP', .3, 0, 1, .05, 'How strongly the end joint is pulled toward two thirds of the middle joint\'s bend.'),
  { key: 'thumbHinges', label: 'Thumb hinges', type: 'boolean', default: true, hint: 'Bend the thumb\'s knuckle and end joint as hinges, in a frame fixed to the palm.' },
  number('fingertipHold', 'Fingertip hold', 1, 0, 1, .05, 'How firmly each fingertip stays where it was measured while the joints behind it are fixed.'),
]);
