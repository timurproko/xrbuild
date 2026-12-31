import type { Job, JobContext, JobKind } from '../../jobs.ts';
import type { PluginCatalog } from '../../extension-catalog.ts';
import type { EventBus } from '../../platform/events.ts';
import type { listProviders } from '../../host-build.ts';

/** Starts a panel job the way the panel's own jobs start: one kind, its project, a title and its work. */
export type StartPanelJob = (kind: JobKind, projectId: string | null, title: string, work: (ctx: JobContext) => Promise<unknown>) => Job;

/**
 * What the plugin service cycle needs from the panel: its paths and events, the shared busy holds the cycle reads and
 * writes, and the few features it reaches. The panel implements each member with one line over its own state, so the
 * busy holds keep one owner (the activity registry) and the cycle never reaches into Panel.
 */
export interface PluginsHost {
  readonly repo: string;
  readonly workspace: string;
  readonly events: Pick<EventBus, 'emit'>;
  activeJobs(): Job[];
  startJob: StartPanelJob;
  /** Built plugins by name; the panel's own member, so a test that overrides it on the panel still takes effect. */
  pluginDirs(): Promise<Record<string, string>>;
  /** The panel's native-provider seam, read at call time so a test that assigns it on the panel still takes effect. */
  nativeProvidersSeam(): unknown;
  disposing(): boolean;
  restartPreparing(): boolean;
  restartPending(): boolean;
  savingHands(): boolean;
  preparingRebuild(): boolean;
  preparingNativeRun(): boolean;
  preparingPreview(): boolean;
  handsBusy(): boolean;
  runnerBusy(): boolean;
  maintainingCache(): boolean;
  changingPlugins(): boolean;
  setChangingPlugins(busy: boolean): void;
  pluginConsumers(): number;
  /** Holds the plugin consumer activity for one plugin-using call; the returned function releases it. */
  enterPluginConsumer(): () => void;
  settingsWritesBusy(): boolean;
  captureOwner(): object | null;
  refuseCaptureConflict(): void;
  refuseRestartFileWrite(): void;
  withRestartFileWrite<T>(work: (check: () => void) => Promise<T>): Promise<T>;
  markWarmActivity(kind: string): void;
  /** The panel's extensions: their busy state and the plugin catalog they load from. */
  extensionsBusy(): boolean;
  extensions: {
    has(key: string): boolean;
    needsRestart(key?: string): boolean;
    invalidate(): Promise<void>;
    refresh(prepared?: PluginCatalog): Promise<void>;
  };
  publishing: { statusReads(): Promise<void>[]; clearStatuses(): void };
  clearFreshness(): void;
  clearHeadsetStatus(): void;
  /** What the last run reported a plugin setting is in use for (shown beside the setting), or null. */
  /** Options a core-owned `choice` field offers, or null when the plugin's own service answers. */
  coreConfigChoices?(pluginKey: string, key: string): Promise<unknown> | null;
  settingInUse(key: string): string | null;
  /** The native providers the workspace lists: the panel's own seam, which tests replace. */
  nativeProviders(repo: string, workspace: string, presentation: boolean): Promise<NativeProviders>;
}

export type NativeProviders = Awaited<ReturnType<typeof listProviders>>;
