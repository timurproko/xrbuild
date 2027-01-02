import type { UpdateStatus, UpdateDeps, UpdateResult, LoadedUpdateRevisions } from '../../update.ts';
import type { Job, JobContext, JobRunner } from '../../jobs.ts';
import type { IncomingRead } from '../../update-incoming.ts';
import type { RemoteUpdateStatus } from '../../remote-updates.ts';
import type { ReviewedCommits } from './service.ts';
import type { HeldReview, HeldDiffLine } from '../../update-held-review.ts';

export interface UpdateRoutePort {
  available(): unknown;
  status(): Promise<Partial<UpdateStatus> & { updating: boolean; queued: boolean }>;
  start(reviewed?: ReviewedCommits): Promise<{ status: number; body: unknown }>;
  incoming(): (IncomingRead & { ready?: true }) | null;
  readIncoming(leave: (stop: () => void) => void): Promise<IncomingRead>;
  heldReview(): Promise<HeldReview>;
  replanHeldReview(): Promise<{ review: HeldReview | null; lines: string[] }>;
  heldDiff(token: string, file: string): Promise<HeldDiffLine[]>;
  backupDiff(ref: string, file: string): Promise<HeldDiffLine[]>;
  startReviewed(token: unknown): Promise<{ status: number; body: unknown }>;
}

export interface UpdateFeaturePorts {
  repo: string;
  workspace: string;
  deps(): Partial<UpdateDeps>;
  panelOrigin(): { instanceId: string; endpoint: string } | undefined;
  instanceId(): string;
  remoteStatus(): RemoteUpdateStatus;
  restartPreparing(): boolean;
  log(text: string): void;
  queuedRetryMs(): number;
  activationState(): { restarting: boolean; restartPreparing: boolean; restartFailure: string | null; restartFailureCode: 'rebuild-required' | null; appRun: number | null };
  maintenanceActivity(): string[];
  beginRestart(): void;
  /** The ids of the pages whose event stream is open. */
  connectedPages?(): string[];
  emit(type: 'update-activation' | 'update-queued', payload: unknown): void;
  startJob(...args: Parameters<JobRunner['start']>): Job;
  jobs: Pick<JobRunner, 'active' | 'wait'>;
  isDisposing(): boolean;
  waitForServices(): Promise<void>;
  checkServices(): Promise<void>;
  refuseCaptureConflict(): void;
  restartPending(): boolean;
  handsBusy(): boolean;
  appHoldsHost(): boolean;
  quitPending(): boolean;
  desktopSetupBusy(): Promise<boolean>;
  pauseRemoteChecks(): Promise<void> | undefined;
  resumeRemoteChecks(): Promise<unknown> | void;
  /** Settles once the fetch's Git has exited, also after `signal` stopped it. */
  fetchSources(signal: AbortSignal): Promise<void>;
}

export interface UpdateActivation {
  instanceId: string;
  jobId: number;
  message: string;
  restarting: boolean;
  restartPreparing: boolean;
  restartFailure: string | null;
  restartFailureCode: 'rebuild-required' | null;
  appRun: number | null;
}

export interface UpdateActivationState { jobId: number; message: string; notBefore: number }
export type UpdatePortsLoaded = LoadedUpdateRevisions;
export type UpdatePortsResult = UpdateResult;
export type UpdateJobContext = JobContext;
