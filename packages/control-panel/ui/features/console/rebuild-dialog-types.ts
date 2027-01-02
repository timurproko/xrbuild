// The public shapes of the rebuild dialog, kept apart so rebuild-dialog.ts stays within its size ceiling.
export interface RebuildRepoResult {
  role: 'core' | 'workspace'; roles?: Array<'core' | 'workspace'>; state: string; held?: string[];
  heldBackup?: {ref: string; files: string[]}; merged?: {branch: string; commit: string}; defaultBranch?: string | null;
  from?: string | null; to?: string | null; error?: string | null; step?: string; recoveryBlock?: string; blockingFiles?: string[];
}
export interface RebuildJob {
  id?: number;
  kind?: string;
  title?: string;
  step?: string | null;
  stage?: string | null;
  /** An install's current counted step line (`Step X of Y: name`), kept apart from the trimmed lines. */
  counted?: string | null;
  result?: {
    state?: string; summary?: string; restartRequired?: boolean; restart?: boolean; title?: string; repositoryLines?: string[]; nextAction?: string;
    repositories?: RebuildRepoResult[];
    steps?: Array<{id: string; state: string}>;
    apps?: {failed?: Array<{name: string}>; rebuilt?: unknown[]};
    pluginsReloaded?: unknown[];
  } | null;
  state: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  cancelled?: boolean;
  cancelling?: boolean;
  cancellable?: boolean;
  cancelBlocked?: string;
  restartRefused?: unknown;
  error?: string | null;
  lines?: string[];
}
export interface RebuildPresentation {
  warning?: string;
  state: 'running' | 'done' | 'failed';
  step?: 'check' | 'fetch' | 'lfs' | 'pull' | 'setup' | 'rebuild';
  title: string;
  message: string;
  output: string;
  outputHidden?: boolean;
  progress?: {at: number; total: number} | null;
  queued?: boolean;
  clean?: boolean;
  running: boolean;
  succeeded: boolean;
  cancelled?: boolean;
  sharedError?: boolean;
}
export interface RebuildRecovery {
  retry?: () => unknown; restart?: () => unknown; cancel?: (jobId: number) => unknown; held?: (job: RebuildJob) => unknown;
}
export type LogReader = (job: RebuildJob | null, fallback: string) => string | Promise<string>;
export interface ReviewHandlers {update?(): unknown; retry?(): unknown; dismiss?(): unknown}
export interface RebuildProgressController {
  element: HTMLDialogElement;
  reserve(): ReservedJobProgress;
  setLogReader(callback: LogReader): void;
  setRecovery(callbacks: RebuildRecovery): void;
  addRecovery(callbacks: RebuildRecovery): void;
  render(job: RebuildJob | null, error?: string, showFailure?: boolean): RebuildPresentation;
  show(job?: RebuildJob | null, error?: string): void;
  showReview(view: ReviewView, handlers: ReviewHandlers): void;
  close(options?: {restart?: boolean}): void;
  dispose(): void;
}
export interface JobProgressAction extends Pick<RebuildProgressController, 'show' | 'setLogReader' | 'setRecovery'> {
  readonly open: boolean;
  readonly hasOtherProgress: boolean;
  addRecovery(callbacks: RebuildRecovery): void;
  render(job: RebuildJob | null, error?: string): RebuildPresentation | undefined;
  close(options?: {restart?: boolean}): void;
}
export interface ReservedJobProgress extends JobProgressAction, Pick<RebuildProgressController, 'showReview'> {}
export interface JobInPlaceOptions {
  /** True once the press that started the job was ended: the follow stops and shows nothing more. */
  retired?: () => boolean;
  reviewed?: {core?: string; workspace?: string}; progress?: JobProgressAction; onRetry?: () => unknown; onJob?: (job: RebuildJob) => void;
  onComplete?: (job: RebuildJob) => void; quiet?: boolean; all?: boolean;
}
export interface UpdateRepoStatus {role: 'core' | 'workspace'; available: boolean; reason: string | null; branch: string | null; upstream: string | null; ahead: number; behind: number; dirty: number; checkedMs: number | null; unfinished: boolean; sameAsCore?: boolean; held?: string[]}
export interface IncomingChangeRecord {sha: string; name: string; body: string; at: string; pull: number | null}
export interface IncomingRepoRecord {role: 'core' | 'workspace'; roles?: Array<'core' | 'workspace'>; state: 'ok' | 'failed'; error: string | null; defaultBranch: string | null; tip: string | null; unfinished?: boolean; changes: IncomingChangeRecord[]}
export interface IncomingReadRecord {checkedMs: number; repositories: IncomingRepoRecord[]}
export interface ReviewView {
  state: 'running' | 'idle' | 'done' | 'failed';
  title: string;
  message: string;
  groups: Array<{key: string; label: string; warning?: string; changes: Array<{sha: string; name: string; body: string; pull: number | null; ago: string}>}>;
  update: 'ready' | null;
  retry: 'primary' | 'plain' | null;
  close: boolean;
}
