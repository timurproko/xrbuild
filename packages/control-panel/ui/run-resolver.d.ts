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
export function resolveRun(source: RunViewSource): ResolvedRunView | null;

type Projection = 'orthographic' | 'perspective';
export function resolveRun(source: { operation: 'host-runtime'; backend: 'native'; display: string; flat: boolean }): {
  cameraProjection: Projection; view: '2d' | undefined; external: boolean;
};
export function resolveRun(source: { operation: 'host-runtime'; backend: 'package'; display: string; run: { fullscreen: boolean; flat: boolean }; forcedFullscreen?: boolean }): {
  desktopFullscreen: boolean;
  config: { cameraProjection?: Projection; view?: '2d'; displayFallback?: 'desktop' };
};
