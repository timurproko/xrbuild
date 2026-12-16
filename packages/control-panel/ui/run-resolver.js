// Run resolution consumes facts gathered by callers. Neither the workspace/browser stores nor running app state are read here.
import { classifyRecord, presetParameters, resolveRunSnapshot, runEntryFor, RunValueError, valuesOfRecord, writeParameter } from './run-model.js';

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

const cameraProjection = flat => flat ? 'orthographic' : 'perspective';

function resolveManagedLaunch({ backend, requested, personal, runDefaults }) {
  const preview = backend === 'preview';
  const flat = requested.flat ?? personal?.flat ?? (!preview ? runDefaults?.flat : undefined) ?? false;
  const desktop = preview || requested.desktop || personal ? {
    fullscreen: requested.desktop?.fullscreen ?? personal?.fullscreen ?? false,
    monitor: requested.desktop?.monitor ?? personal?.monitor ?? 0,
  } : undefined;
  return { flat, desktop, projection: cameraProjection(flat), debugPreset: requested.debugPreset ?? personal?.debugPreset };
}

function resolveHostRuntime({ backend, display, flat, run, platformFullscreen, forcedFullscreen }) {
  const external = display !== 'desktop';
  if (backend === 'native') return { cameraProjection: cameraProjection(flat), view: flat && external ? '2d' : undefined, external };
  // Package defaults are carried by the host; write an explicit camera config only for the 2D choice.
  return {
    desktopFullscreen: forcedFullscreen === true || (run ? run.fullscreen : platformFullscreen === 'true'),
    config: {
      ...(run?.flat ? { cameraProjection: cameraProjection(true), ...(external ? { view: '2d' } : {}) } : {}),
      ...(external ? { displayFallback: 'desktop' } : {}),
    },
  };
}

function resolveDeliveryManifest({ registry, manifest, run }) {
  if (!run) return manifest;
  const found = classifyRecord(registry, run);
  if (!('entry' in found)) throw new RunValueError(`Run preset ${found.reason}`);
  if (found.problem) throw new RunValueError(found.problem);
  const { entry } = found, { declaration, builds } = entry;
  if (!builds || builds.target !== (manifest.target ?? 'host') || (builds.platform !== undefined && builds.platform !== manifest.platform)) {
    // Browser preview values, or Desktop values for a non-host target, leave the build's own choices.
    if (!builds?.platform) return manifest;
    const name = declaration.platform;
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    throw new RunValueError(`A ${label} run preset requires a ${label} build`);
  }
  const values = valuesOfRecord(entry, run);
  let next = manifest;
  for (const param of presetParameters(declaration)) {
    if (param.binding && 'preference' in param.binding) continue;
    next = writeParameter(param, values[param.id], next, { ownerKey: entry.ownerKey, elide: false }).manifest;
  }
  return next;
}

/** Resolve the requested consumer view. The consumer, not a preset or the picker, chooses the operation. */
export function resolveRun(source) {
  switch (source.operation) {
    case 'view': return resolveView(source);
    case 'page-launch': return resolvePageLaunch(source);
    case 'managed-launch': return resolveManagedLaunch(source);
    case 'host-runtime': return resolveHostRuntime(source);
    case 'delivery-manifest': return resolveDeliveryManifest(source);
    default: throw new TypeError('Unknown Run resolution operation');
  }
}
