// Run resolution consumes facts gathered by callers. Neither the workspace/browser stores nor running app state are read here.
import { resolveRunSnapshot, runEntryFor, type ResolvedRunSnapshot, type RunRegistry, type RunRegistryEntry, type RunSnapshotSource } from './run-model.ts';

export interface ResolvedRunView extends ResolvedRunSnapshot {
  entry: Readonly<RunRegistryEntry>;
  /** Fields see all facts, including the disabled display exception. */
  facts: Record<string, unknown>;
  /** Presets, summary and effective values omit field-only facts. */
  valueFacts: Record<string, unknown>;
}
export interface RunViewSource extends Omit<RunSnapshotSource, 'manifest' | 'ownerKey' | 'fieldFacts'> {
  operation: 'view';
  registry: RunRegistry;
  manifest: object | null | undefined;
  /** Omit a list while discovery is pending; an empty list is a loaded result. */
  screens?: { monitor?: { option: string; label?: string }; monitors?: ReadonlyArray<{ index: number; option?: string }>; providers?: ReadonlyArray<{ name: string; role?: string; builtin?: boolean }> };
}

type Projection = 'orthographic' | 'perspective';
export interface HostRuntimeNative {
  operation: 'host-runtime'; backend: 'native'; display: string; flat: boolean;
}
export interface HostRuntimePackage {
  operation: 'host-runtime'; backend: 'package'; display: string; run: { fullscreen: boolean; flat: boolean }; forcedFullscreen?: boolean;
}
export interface HostRuntimeNativeResult { cameraProjection: Projection; view: '2d' | undefined; external: boolean }
export interface HostRuntimePackageResult {
  desktopFullscreen: boolean;
  config: { cameraProjection?: Projection; view?: '2d'; displayFallback?: 'desktop' };
}

const cameraProjection = (flat: boolean): Projection => flat ? 'orthographic' : 'perspective';

// A disabled provider unlocks the field, but still counts as external for chips and preset comparison.
function resolveView({ registry, manifest, preferences, preferenceOverrides, runDefaults, facts = {}, screens = {} }: RunViewSource): ResolvedRunView | null {
  const entry = manifest ? runEntryFor(registry, manifest as { target?: string; platform?: string }) : null;
  if (!manifest || !entry) return null;
  const { displayUnavailable, ...valueFacts } = facts;
  const resolved = resolveRunSnapshot(entry.declaration, {
    manifest, preferences, preferenceOverrides, runDefaults, ownerKey: entry.ownerKey, facts: valueFacts, fieldFacts: facts,
  });
  for (const field of entry.declaration.parameters) {
    const projection = (field.binding as { projection?: string } | undefined)?.projection;
    if (!projection || !['display-monitor', 'monitor'].includes(projection)) continue;
    const { display, monitor } = resolved.snapshot.stored[field.id] as { display: string; monitor: number };
    if (display !== 'desktop') {
      if (displayUnavailable || (screens.providers && !screens.providers.some(p => p.role === 'display' && !p.builtin && p.name === display)))
        resolved.unavailable[field.id] = [display];
    } else if (screens.monitor) {
      // The saved screen, named by its picker option: 'primary' always is one.
      if (screens.monitors && screens.monitor.option !== 'primary' && !screens.monitors.some(p => p.option === screens.monitor!.option)) resolved.unavailable[field.id] = [`desktop:${screens.monitor.option}`];
    } else if (screens.monitors && !(screens.monitors.length ? screens.monitors.some(p => p.index === monitor) : monitor === 0)) {
      resolved.unavailable[field.id] = [`desktop:${monitor}`];
    }
  }
  return { entry, facts, valueFacts, ...resolved };
}

function resolveHostRuntime(source: HostRuntimeNative | HostRuntimePackage): HostRuntimeNativeResult | HostRuntimePackageResult {
  const { display } = source;
  const external = display !== 'desktop';
  if (source.backend === 'native') { const { flat } = source; return { cameraProjection: cameraProjection(flat), view: flat && external ? '2d' : undefined, external }; }
  const { run, forcedFullscreen } = source;
  // Package defaults are carried by the host; write an explicit camera config only for the 2D choice.
  return {
    desktopFullscreen: forcedFullscreen === true || run.fullscreen,
    config: {
      ...(run.flat ? { cameraProjection: cameraProjection(true), ...(external ? { view: '2d' as const } : {}) } : {}),
      ...(external ? { displayFallback: 'desktop' as const } : {}),
    },
  };
}

/** Resolve the requested consumer view. The consumer, not a preset or the picker, chooses the operation. */
export function resolveRun(source: RunViewSource): ResolvedRunView | null;
export function resolveRun(source: HostRuntimeNative): HostRuntimeNativeResult;
export function resolveRun(source: HostRuntimePackage): HostRuntimePackageResult;
export function resolveRun(source: RunViewSource | HostRuntimeNative | HostRuntimePackage): ResolvedRunView | null | HostRuntimeNativeResult | HostRuntimePackageResult {
  switch (source.operation) {
    case 'view': return resolveView(source);
    case 'host-runtime': return resolveHostRuntime(source);
    default: throw new TypeError('Unknown Run resolution operation');
  }
}
