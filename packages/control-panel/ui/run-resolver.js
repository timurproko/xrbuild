// Run resolution consumes facts gathered by callers. Neither the workspace/browser stores nor running app state are read here.
import { resolveRunSnapshot, runEntryFor } from './run-model.js';

// A disabled provider unlocks the field, but still counts as external for chips and preset comparison.
function resolveView({ registry, manifest, preferences, preferenceOverrides, runDefaults, facts = {}, screens = {} }) {
  const entry = manifest ? runEntryFor(registry, manifest) : null;
  if (!entry) return null;
  const { displayUnavailable, ...valueFacts } = facts;
  const resolved = resolveRunSnapshot(entry.declaration, {
    manifest, preferences, preferenceOverrides, runDefaults, ownerKey: entry.ownerKey, facts: valueFacts, fieldFacts: facts,
  });
  for (const field of entry.declaration.parameters) {
    if (!['display-monitor', 'monitor'].includes(field.binding?.projection)) continue;
    const { display, monitor } = resolved.snapshot.stored[field.id];
    if (display !== 'desktop') {
      if (displayUnavailable || (screens.providers && !screens.providers.some(p => p.role === 'display' && !p.builtin && p.name === display)))
        resolved.unavailable[field.id] = [display];
    } else if (screens.monitors && !(screens.monitors.length ? screens.monitors.some(p => p.index === monitor) : monitor === 0)) {
      resolved.unavailable[field.id] = [`desktop:${monitor}`];
    }
  }
  return { entry, facts, valueFacts, ...resolved };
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