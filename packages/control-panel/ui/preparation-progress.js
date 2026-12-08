// The existing build-title formatter is shared with the dependency-free preparation page.
import { progressLabel, setProgressTitle } from './design-system.js';
export const PREPARING_TITLE = 'Preparing workspace';
// The quick check before the copy (a few milliseconds) is part of the first step, so the count starts where a person
// can see it; a start that reuses its snapshot names that step CHECKING_STEP, as it copies nothing.
export const PREPARATION_STEPS = Object.freeze(['Copying workspace.', 'Copying prepared runtimes.', 'Preparing application runtime.', 'Starting panel.']);
export const CHECKING_STEP = 'Checking workspace.';
export function preparationProgress(state) {
  const at = Number(state?.at);
  return { at: Number.isInteger(at) && at >= 1 && at <= PREPARATION_STEPS.length ? at : 1, total: PREPARATION_STEPS.length };
}
export function preparationMessage(state) {
  return state?.step || PREPARATION_STEPS[preparationProgress(state).at - 1];
}
export function renderPreparationTitle(title, state) {
  const progress = preparationProgress(state);
  setProgressTitle(title, PREPARING_TITLE, progress);
  return `${PREPARING_TITLE} ${progressLabel(progress)}`;
}
