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
    } else if (screens.monitor) {
      // The saved screen, named by its picker option: 'primary' always is one.
      if (screens.monitors && screens.monitor.option !== 'primary' && !screens.monitors.some(p => p.option === screens.monitor.option)) resolved.unavailable[field.id] = [`desktop:${screens.monitor.option}`];
    } else if (screens.monitors && !(screens.monitors.length ? screens.monitors.some(p => p.index === monitor) : monitor === 0)) {
      resolved.unavailable[field.id] = [`desktop:${monitor}`];
    }
  }
  return { entry, facts, valueFacts, ...resolved };
}

const cameraProjection = flat => flat ? 'orthographic' : 'perspective';

function resolveHostRuntime({ backend, display, flat, run, forcedFullscreen }) {
  const external = display !== 'desktop';
  if (backend === 'native') return { cameraProjection: cameraProjection(flat), view: flat && external ? '2d' : undefined, external };
  // Package defaults are carried by the host; write an explicit camera config only for the 2D choice.
  return {
    desktopFullscreen: forcedFullscreen === true || run.fullscreen,
    config: {
      ...(run.flat ? { cameraProjection: cameraProjection(true), ...(external ? { view: '2d' } : {}) } : {}),
      ...(external ? { displayFallback: 'desktop' } : {}),
    },
  };
}

/** Resolve the requested consumer view. The consumer, not a preset or the picker, chooses the operation. */
export function resolveRun(source) {
  switch (source.operation) {
    case 'view': return resolveView(source);
    case 'host-runtime': return resolveHostRuntime(source);
    default: throw new TypeError('Unknown Run resolution operation');
  }
}
