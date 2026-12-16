import type { ResolvedRunSnapshot, RunRegistry, RunRegistryEntry, RunSnapshotSource } from './run-model.js';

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
interface SwitchObservation { checked: boolean; inverted?: boolean }
export interface PageLaunchSource {
  operation: 'page-launch';
  backend: 'native' | 'preview';
  manifest?: { display?: string; plugins?: { desktop?: { monitor?: unknown } } } | null;
  preferences: { flat: boolean; fullscreen: boolean; dev: boolean };
  controls: Partial<Record<'flat' | 'fullscreen' | 'dev', SwitchObservation>>;
  canDev?: boolean;
  displayDisabled?: boolean;
}
export interface ResolvedPageLaunch { mode: 'dev' | 'built'; flat: boolean; fullscreen: boolean; monitor: number }
export function resolveRun(source: RunViewSource): ResolvedRunView | null;
export function resolveRun(source: PageLaunchSource): ResolvedPageLaunch;

type Projection = 'orthographic' | 'perspective';
interface DesktopOptions { fullscreen: boolean; monitor: number }
interface ManagedLaunchSource {
  operation: 'managed-launch';
  backend: 'native' | 'preview';
  requested: { flat?: boolean; desktop?: Partial<DesktopOptions>; debugPreset?: string };
  personal?: Partial<DesktopOptions> & { flat?: boolean; debugPreset?: string };
  runDefaults?: { flat?: boolean };
}
interface ManagedLaunch {
  flat: boolean;
  desktop: DesktopOptions | undefined;
  projection: Projection;
  debugPreset: string | undefined;
}
export function resolveRun(source: ManagedLaunchSource & { backend: 'preview' }): ManagedLaunch & { desktop: DesktopOptions };
export function resolveRun(source: ManagedLaunchSource): ManagedLaunch;

export function resolveRun(source: { operation: 'host-runtime'; backend: 'native'; display: string; flat: boolean }): {
  cameraProjection: Projection; view: '2d' | undefined; external: boolean;
};
export function resolveRun(source: { operation: 'host-runtime'; backend: 'package'; display: string; run?: { fullscreen?: boolean; flat?: boolean };
  platformFullscreen?: unknown; forcedFullscreen?: boolean }): {
  desktopFullscreen: boolean | undefined;
  config: { cameraProjection?: Projection; view?: '2d'; displayFallback?: 'desktop' };
};
export function resolveRun<M extends { target?: string; platform?: string }>(source: {
  operation: 'delivery-manifest'; registry: RunRegistry; manifest: M; run?: object;
}): M;
