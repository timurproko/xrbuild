import { runPreferenceKeys, runPreferenceRead } from '../../../shared/models/run-page-model.js';
import { preferenceId } from '../detail.js';
import { platformChoiceOf } from '../../../shared/models/platform-choice.js';
import { projectRunView } from './run-fields.js';

/** Dev server is how this browser starts an app; it is the one Run choice that is not the app's. */
export const devPreferenceKeys = (p) => runPreferenceKeys('dev', { preferenceId: preferenceId(p), projectId: p.id, platformChoice: platformChoiceOf(p.manifest) });

/** The Dev server choice saved in this browser (an older key is read once and kept under the app's), or undefined. */
export function devPreference(p) {
  const keys = devPreferenceKeys(p), resolved = runPreferenceRead(keys, keys.map(key => localStorage.getItem(key)));
  if (resolved.copy) localStorage.setItem(resolved.copy.key, resolved.copy.value);
  return resolved.value;
}

/** A Run preference as the app's Run declaration reads it: the saved choice, else its declared default. */
export const runPreference = (name, p) => {
  const view = projectRunView(p), param = view?.entry.declaration.parameters.find((candidate) => candidate.binding?.preference === name);
  return param ? view.snapshot.stored[param.id] === true : false;
};

export const devMode = (p) => runPreference('dev', p);

export const flatMode = (p) => runPreference('flat', p);
