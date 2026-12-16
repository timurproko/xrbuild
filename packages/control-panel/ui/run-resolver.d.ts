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
  screens?: { monitors?: ReadonlyArray<{ index: number }>; providers?: ReadonlyArray<{ name: string; role?: string; builtin?: boolean }> };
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