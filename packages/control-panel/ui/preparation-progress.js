// The existing build-title formatter is shared with the dependency-free preparation page.
import { progressLabel, setProgressTitle } from './design-system.js';
export const PREPARING_TITLE = 'Preparing workspace';
export const PREPARATION_STEPS = Object.freeze(['Checking workspace.', 'Copying workspace.', 'Copying prepared runtimes.', 'Preparing application runtime.', 'Starting panel.']);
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
