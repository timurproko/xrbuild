// Run resolution consumes facts gathered by callers. Neither the workspace/browser stores nor running app state are read here.
import { resolveRunSnapshot, runEntryFor } from './run-model.js';

// A disabled provider unlocks the field, but still counts as external for chips and preset comparison.
function resolveView({ registry, manifest, preferences, runDefaults, facts = {} }) {
  const entry = manifest ? runEntryFor(registry, manifest) : null;
  if (!entry) return null;
  const { displayUnavailable: _fieldOnly, ...valueFacts } = facts;
  return { entry, facts, valueFacts, ...resolveRunSnapshot(entry.declaration, { manifest, preferences, runDefaults, ownerKey: entry.ownerKey, facts: valueFacts }) };
}

const switchValue = (control, fallback) => control ? control.checked !== (control.inverted === true) : fallback;

function resolvePageLaunch({ backend, manifest, preferences, controls, canDev, displayDisabled }) {
  const preview = backend === 'preview';
  const external = !preview && !displayDisabled && (manifest?.display ?? 'desktop') !== 'desktop';
  const monitor = manifest?.plugins?.desktop?.monitor;
  return {
    mode: canDev && switchValue(controls.dev, preferences.dev) ? 'dev' : 'built',
    flat: switchValue(controls.flat, preferences.flat),
    fullscreen: switchValue(controls.fullscreen, external || preferences.fullscreen),
    monitor: preview ? Math.max(0, Number(monitor) || 0) : displayDisabled ? 0 : Number(monitor ?? 0),
  };
}

/** Resolve the requested consumer view. The consumer, not a preset or the picker, chooses the operation. */
export function resolveRun(source) {
  switch (source.operation) {
    case 'view': return resolveView(source);
    case 'page-launch': return resolvePageLaunch(source);
    default: throw new TypeError('Unknown Run resolution operation');
  }
}