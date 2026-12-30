import type { ActivityLog } from '../../activity-log.ts';
import type { BuildInputs } from '../../build-inputs.ts';
import type { PreparationRequest } from '../../preparations.ts';
import type { DeliveryOwner, DeliveryUse } from '../../delivery-prerequisites.ts';
import type { Job, JobContext, JobRunner } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';

/** What a Build has resolved its package to need; the prepared-runtimes entry of the preparation list reads it. */
export interface DeliveryNeeds { owners: DeliveryOwner[]; use: DeliveryUse; mesh?: DeliveryOwner }
export type RebuildPreparationRequest = PreparationRequest<DeliveryNeeds>;

/** The body of POST host/setup: what the desktop setup step is asked to do. */
export interface DesktopSetupBody { action?: unknown; revision?: unknown; confirm?: unknown }

/** One entry of the preparation list as a background check reads it: its id, label and whether it applies to a request. */
export interface PendingPreparation { id: string; label: string; preparedBy: boolean }

/** What the rebuild feature needs from the panel: its paths, jobs, state readers and the shared build helpers it does not own. */
export interface RebuildPort {
  /** The labels of the preparation entries that are not ready, for the Rebuild needed notice. */
  pendingNoticeLabels(): Promise<string[]>;
  paths(): { repo: string; workspace: string; projects: string };
  activeJobs(): Job[];
  waitForJob: JobRunner['wait'];
  cancelBackgroundJobs(waitMs?: number): Promise<unknown>;
  startJob(...args: Parameters<JobRunner['start']>): Job;
  admitJob(preparation: RebuildPreparationRequest | null, only: readonly string[] | undefined, ...args: Parameters<JobRunner['start']>): Job;
  startPreparedJob(preparation: RebuildPreparationRequest | null, ...args: Parameters<JobRunner['start']>): Job;
  liveCoreFolders(projectId: string): readonly string[];
  runnerProjectId(): string | null;
  /** Hands, a host run or its preparation: the host step of Rebuild refuses while any is busy. */
  hostBusy(): boolean;
  /** Every busy reason of the panel except the background keeper's own (plugin discovery, a session, an Update, ...). */
  panelBusy(): boolean;
  disposing(): boolean;
  pendingPreparations(): Promise<PendingPreparation[]>;
  /** Refuses a build of this app while a host run or preview preparation is under way. */
  refuseIfLaunchBlocked(p: Project): void;
  restart(): void;
  activity: Pick<ActivityLog, 'append'>;
  desktopBusy(): Promise<boolean>;
  desktopTools(): Promise<{ cmake?: string | null }>;
  desktopCheck(): Promise<unknown>;
  setupDesktop(body: DesktopSetupBody): Promise<Job>;
  prepareProject(p: Project): Promise<Project>;
  manifestOf(p: Project): Manifest;
  editableManifest(p: Project): Manifest;
  entryOf(p: Project, m: Manifest): string;
  writableRoot(p: Project): string;
  /** The shared build helpers stay in the panel: publishing and headset Run use them too. */
  checkEffectiveManifest(p: Project): Promise<void>;
  buildInputsOf(p: Project, m: Manifest): Promise<BuildInputs>;
  finalizeBrowserOutput(p: Project, m: Manifest, checkOnly?: boolean): Promise<boolean>;
  recordBrowserBuild(p: Project, entry: string, inputs: BuildInputs): Promise<void>;
  rebuildBrowserOutput(p: Project, m: Manifest, ctx: JobContext, install?: { unfrozen?: boolean; refresh?: boolean }): Promise<void>;
}

/** The part of the feature the HTTP routes call. */
export interface RebuildRoutePort {
  backgroundRebuildState(): { enabled: boolean; forced: boolean };
  setBackgroundRebuild(enabled: boolean): { enabled: boolean; forced: boolean };
  retryBackgroundRebuild(): boolean;
  /** The reason Rebuild of the host is refused now, or null when it may start. */
  hostRebuildRefusal(): Promise<string | null>;
  /** The Rebuild needed notice and the host's freshness, as GET host reports them. */
  hostStatus(): Promise<object>;
  hostRebuild(all: boolean): Job;
  desktopCheck(): Promise<unknown>;
  setupDesktop(body: DesktopSetupBody): Promise<Job>;
}
