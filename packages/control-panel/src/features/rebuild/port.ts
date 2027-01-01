import type { ActivityLog } from '../../activity-log.ts';
import type { HostRunner } from '../../host-runner.ts';
import type { HandSessions } from '../../hand-session.ts';
import type { JobRunner } from '../../jobs.ts';
import type { LaunchState } from '../../launch-blockers.ts';
import type { PreparationList } from '../../preparations.ts';
import type { JobContext, Job } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { DesktopSetupBody, DeliveryNeeds, RebuildPort, RebuildPreparationRequest } from './contracts.ts';

/** The panel members the rebuild port reads; each is read when the port is called. */
export interface RebuildHost {
  readonly repo: string;
  readonly workspace: string;
  readonly projects: string;
  readonly jobs: JobRunner;
  readonly runner: HostRunner;
  readonly handSessions: HandSessions;
  readonly activity: ActivityLog;
  readonly preparations: PreparationList<JobContext, DeliveryNeeds>;
  readonly preparingNativeRun: boolean;
  readonly preparingPreview: boolean;
  readonly disposing: boolean;
  readonly desktopSetup: { isBusy(): Promise<boolean>; check(): Promise<unknown>; deps: { tools(): Promise<{ cmake?: string | null }> } };
  startJob(...args: Parameters<JobRunner['start']>): Job;
  admitJob(preparation: RebuildPreparationRequest | null, only: readonly string[] | undefined, ...args: Parameters<JobRunner['start']>): Job;
  startPreparedJob(preparation: RebuildPreparationRequest | null, ...args: Parameters<JobRunner['start']>): Job;
  rebuildPanelBusy(): boolean;
  refuseIfLaunchBlocked(p: Project, state: LaunchState): void;
  beginRestart(): void;
  setupDesktop(body: DesktopSetupBody): Promise<Job>;
  prepareProject(p: Project): Promise<Project>;
  manifestOf(p: Project): Manifest;
  editableManifest(p: Project): Manifest;
  entryOf(p: Project, m: Manifest): string;
  writableRoot(p: Project): string;
  ensureInstalled(ctx: Pick<JobContext, 'run' | 'line' | 'jobId'>, refresh?: boolean, unfrozen?: boolean): Promise<void>;
  appEnv(): Record<string, string>;
}

/** The rebuild feature's ports: what it reads from and calls on the panel. Each reads the panel when it is called. */
export function rebuildPort(host: RebuildHost): RebuildPort {
  return {
    paths: () => ({ repo: host.repo, workspace: host.workspace, projects: host.projects }),
    activeJobs: () => host.jobs.active(),
    waitForJob: job => host.jobs.wait(job),
    cancelBackgroundJobs: waitMs => waitMs === undefined ? host.jobs.cancelBackground() : host.jobs.cancelBackground(waitMs),
    startJob: (...args) => host.startJob(...args),
    admitJob: (preparation, only, ...args) => host.admitJob(preparation, only, ...args),
    startPreparedJob: (preparation, ...args) => host.startPreparedJob(preparation, ...args),
    liveCoreFolders: id => host.runner.liveCoreFolders(id),
    runnerProjectId: () => host.runner.projectId,
    appRunning: id => host.runner.busy && host.runner.projectId === id,
    hostBusy: () => !!(host.handSessions.busy || host.preparingNativeRun || host.runner.busy),
    panelBusy: () => host.rebuildPanelBusy(),
    disposing: () => host.disposing,
    pendingPreparations: async () => {
      const request: RebuildPreparationRequest = { action: 'rebuild', native: true };
      return (await host.preparations.pending(request)).map(item => ({ id: item.entry.id, label: item.entry.label, preparedBy: item.entry.preparedBy(request) }));
    },
    refuseIfLaunchBlocked: p => host.refuseIfLaunchBlocked(p, { preparingNativeRun: host.preparingNativeRun, preparingPreview: host.preparingPreview }),
    restart: () => host.beginRestart(),
    activity: { append: entry => host.activity.append(entry) },
    pendingNoticeLabels: async () => (await host.preparations.pending({ action: 'notice' })).map(item => item.entry.label),
    desktopBusy: () => host.desktopSetup.isBusy(),
    desktopTools: () => host.desktopSetup.deps.tools(),
    desktopCheck: () => host.desktopSetup.check(),
    setupDesktop: body => host.setupDesktop(body),
    prepareProject: p => host.prepareProject(p),
    manifestOf: p => host.manifestOf(p),
    editableManifest: p => host.editableManifest(p),
    entryOf: (p, m) => host.entryOf(p, m),
    writableRoot: p => host.writableRoot(p),
    ensureInstalled: (...args) => host.ensureInstalled(...args),
    appEnv: () => host.appEnv(),
  };
}
