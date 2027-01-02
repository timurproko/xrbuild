// One framework-neutral host rebuild dialog for Control Panel, Plugins Manager and registered tools.
import {easeDialogSize, setProgressTitle, stepProgress} from '../../design-system/design-system.js';
import {requireConsoleViews} from './console-views.js';
import {desktopSetupBeforeRebuild} from './desktop-setup.js';
import {showErrorDialog} from '../../design-system/enhancers/error-dialog.js';
import {followLog, installJobLogCopy, readJobLog} from '../../design-system/enhancers/job-log.js';
import {toast} from '../../design-system/enhancers/toast.js';
import {announceUpdateNotice, heldRefusal, repoLabel, updateDetails} from './update-notice.js';
import {displayJobLines, failureSummary, jobFailureMessage, queuedJobText, stageProgress} from '../../shared/models/job-lines.ts';
import {INSTALL_TITLES, installedItem} from '../../shared/models/install-window.ts';
import {CANCELLED, cancelledJob} from '../../shared/models/cancelled.ts';

import type {RebuildRepoResult, RebuildJob, RebuildPresentation, RebuildRecovery, LogReader, ReviewHandlers, RebuildProgressController, JobProgressAction, ReservedJobProgress, JobInPlaceOptions, UpdateRepoStatus, IncomingChangeRecord, IncomingRepoRecord, IncomingReadRecord, ReviewView} from './rebuild-dialog-types.ts';
export type {RebuildRepoResult, RebuildJob, RebuildPresentation, RebuildRecovery, ReviewHandlers, RebuildProgressController, JobProgressAction, ReservedJobProgress, JobInPlaceOptions, UpdateRepoStatus, IncomingChangeRecord, IncomingRepoRecord, IncomingReadRecord, ReviewView} from './rebuild-dialog-types.ts';
type PanelDocument = Document & {xrbPanelRestarting?: boolean; xrbConsole?: {appRunning?: boolean; showJob(id?: number): void}; xrbStatusBar?: {noteRestartingUpdate(job: RebuildJob): void}};
const panelDocument = () => globalThis.document as PanelDocument | undefined;
type UpdateStepId = 'check' | 'fetch' | 'lfs' | 'pull' | 'setup' | 'rebuild';
type CheckoutRepo = {role: 'core' | 'workspace'; roles?: Array<'core' | 'workspace'>};

const controllers = new WeakMap<HTMLElement, RebuildProgressController>();
// Reserve the whole interaction, including slow prerequisite checks, before another click can queue work.
const maintenance = new Map<string, Promise<RebuildJob | null>>();

function safePanelOrigin(value: string | undefined): string | null {
  try {
    const url = new URL(value as string);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port
      && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
  } catch { return null; }
}

const commitCount = (n: number) => `${n} commit${n === 1 ? '' : 's'}`;
function agoText(ms: number, now: number) {
  const s = (now - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const days = Math.floor(s / 86400);
  if (days < 14) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

/** Cached status only: a successful explicit Update is what establishes fresh default-branch equality. */
export function updateTooltip(status: {core?: UpdateRepoStatus | null; workspace?: UpdateRepoStatus | null} | null, now = Date.now()): string {
  if (!status) return '';
  const {core, workspace} = status;
  const describe = (repo: UpdateRepoStatus | null | undefined, label: string) => {
    if (!repo) return '';
    if (repo.sameAsCore) return 'Workspace: same checkout as core; updated once.';
    if (repo.held?.length) {
      const files = repo.held.join(', ');
      return `${label}: the last Update left conflicting files unchanged: ${files}. Open Update to review them.`;
    }
    if (!repo.available) return `${label}: ${repo.reason ?? 'needs attention.'}`;
    if (repo.ahead && repo.behind) return `${label}: local and cached upstream histories differ. Update moves past local commits a merged pull request already carries and names the ones it cannot place.`;
    if (repo.unfinished) return `${label}: the last update did not finish; run Update again.`;
    const checked = repo.checkedMs ? `, checked ${agoText(repo.checkedMs, now)}` : ', not fetched yet';
    return `${label}: ${repo.behind ? `${commitCount(repo.behind)} behind` : 'no missing commits in'} cached ${repo.upstream || 'upstream'}${checked}.`;
  };
  return [describe(core, 'Core'), describe(workspace, 'Workspace')].filter(Boolean).join(' ');
}

/** The names Update's review gives a checkout: Core, Workspace, or Core/Workspace when one checkout is both. */
const checkoutLabel = (repo: CheckoutRepo) => (repo.roles ?? [repo.role]).map(role => role === 'core' ? 'Core' : 'Workspace').join('/');
const joinNames = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';

/**
 * What the Update dialog shows before Update runs. `phase` is `checking` (only the header, as the small Loading dialog) or
 * `result` (a read just ended, or failed with `error`). A result lists only the checkouts with something to show: changes, or
 * a warning that they could not be read. Pure: the controller draws it, tests read it.
 */
export function reviewPresentation({ phase, read = null, cached = null, error = '' }: {phase: 'checking' | 'result'; read?: IncomingReadRecord | null; cached?: IncomingReadRecord | null; error?: string}, now = Date.now()): ReviewView {
  const group = (repo: IncomingRepoRecord, extra: {warning?: string} = {}) => ({ key: repo.role, label: checkoutLabel(repo), changes: (repo.changes ?? []).map(change => ({ sha: change.sha, name: change.name, body: change.body, pull: change.pull, ago: agoText(Date.parse(change.at), now).replace(/^just now$/, 'Just now') })), ...extra });
  const none = { update: null, retry: null, close: false };
  if (phase === 'checking') return { state: 'running', title: 'Checking for updates', message: 'Refreshing from origin…', groups: [], ...none };
  const repos = read?.repositories ?? [];
  const unread = repos.filter(repo => repo.state === 'failed');
  if (!read || unread.length === repos.length) {
    const last = cached?.checkedMs ? `The list shows the last check, ${agoText(cached.checkedMs, now)}.` : '';
    return { state: 'failed', title: 'Could not check for updates', message: [error || 'Origin did not answer.', last].filter(Boolean).join(' '),
      groups: (cached?.repositories ?? []).filter(repo => repo.changes?.length).map(repo => group(repo, { warning: 'Not refreshed: origin did not answer.' })), ...none, retry: 'primary' };
  }
  const total = repos.reduce((sum, repo) => sum + repo.changes.length, 0);
  const groups = repos.filter(repo => repo.changes.length || repo.state === 'failed')
    .map(repo => group(repo, repo.state === 'failed' ? { warning: `Could not read ${checkoutLabel(repo)}: ${repo.error || 'origin did not answer.'} Update still tries it and reports what happens.` } : {}));
  const unfinished = repos.filter(repo => repo.unfinished);
  // The list Update's badge waited for was read before the dialog opened: it says when, until a refresh replaces it.
  const checked = agoText(read.checkedMs, now);
  if (!total && !unread.length && unfinished.length) return { state: 'idle', title: 'Finish the last update',
    message: `The last update did not finish its setup and rebuild for ${joinNames(unfinished.map(checkoutLabel))}. Update finishes it.`,
    groups, ...none, update: 'ready' };
  if (!total && !unread.length) return { state: 'done', title: 'Already up to date',
    message: `${joinNames(repos.map(checkoutLabel))} match origin/${repos[0].defaultBranch ?? 'main'}, checked ${checked}.`, groups, ...none, close: true };
  return { state: 'idle', title: total ? `${total} new change${total === 1 ? '' : 's'}` : 'No new changes',
    message: unread.length ? `Checked ${joinNames(repos.filter(repo => repo.state === 'ok').map(checkoutLabel))} ${checked}. ${joinNames(unread.map(checkoutLabel))} could not be read.` : `Checked origin ${checked}.`,
    groups, ...none, retry: unread.length ? 'plain' : null, update: 'ready' };
}

/**
 * The header Update opens on for the list the panel holds: its count of new changes once the list its badge waited for is
 * read (`ready`), else the words it shows while it checks. The status bar's Update tooltip shows these same words.
 */
export const reviewTitle = (listed: (IncomingReadRecord & {ready?: boolean}) | null | undefined): string =>
  reviewPresentation(listed?.ready ? {phase: 'result', read: listed, cached: listed} : {phase: 'checking'}).title;

/** The commit of each checkout a review listed: the one Update is pinned to. A checkout that could not be read has none. */
export function reviewedCommits(read: IncomingReadRecord | null | undefined): {core?: string; workspace?: string} {
  return Object.fromEntries((read?.repositories ?? []).filter(repo => repo.state === 'ok' && repo.tip).map(repo => [repo.role, repo.tip]));
}

/** Update steps, in order, as announced by `step <id>` job lines. */
export const UPDATE_STEPS: readonly Readonly<{id: UpdateStepId; title: string; message: string}>[] = Object.freeze([
  Object.freeze({id: 'check', title: 'Check', message: 'Check core and workspace'}),
  Object.freeze({id: 'fetch', title: 'Fetch', message: 'Fetch latest changes'}),
  Object.freeze({id: 'lfs', title: 'LFS', message: 'Download LFS files'}),
  Object.freeze({id: 'pull', title: 'Pull', message: 'Apply latest changes'}),
  Object.freeze({id: 'setup', title: 'Dependencies', message: 'Install core dependencies'}),
  Object.freeze({id: 'rebuild', title: 'Rebuild', message: 'Rebuild'}),
]);

const UPDATE_SUCCESS_TITLES = new Set(['Updated', 'Updated, restart needed', 'Already up to date']);
function updatePresentation(job: RebuildJob, error: string, running: boolean, failed: boolean, phase: string | undefined) {
  // The job carries its current step: /api/jobs sends only the last lines, which long LFS or build output fills.
  const latest = job?.step ?? [...(job?.lines ?? [])].reverse().find((line) => line.startsWith('step '))?.slice('step '.length);
  const at = Math.max(0, UPDATE_STEPS.findIndex((step) => step.id === latest)), step = UPDATE_STEPS[at];
  const result = job?.result, upToDate = result?.state === 'up-to-date';
  const doing = step.id === 'rebuild' ? `Rebuild ${phase ? phase.slice('plugin '.length) : 'plugins'}` : step.message;
  // Also handle an older server process that has just pulled this UI: never replay its full-hash summary.
  const repositoryLines = result?.repositoryLines ?? result?.repositories?.map(repo => {
    const label = (repo.roles ?? [repo.role]).map(role => role === 'core' ? 'Core' : 'Workspace').join('/');
    const revision = repo.state === 'up-to-date' ? 'already up to date' : `${repo.from?.slice(0, 7) ?? 'unknown'} → ${repo.to?.slice(0, 7) ?? 'unknown'}`;
    const reason = repo.state === 'failed' ? `; ${(repo.error || 'needs attention').replace(/^(Check|Fetch|LFS|Pull): (Core|Workspace): /, '').replace(/\.$/, '').slice(0, 360)}` : '';
    return `${label}: ${revision}${reason}.`;
  });
  const nextAction = result?.nextAction ?? (result?.restartRequired ? 'Restart to load updated code.' : failed ? 'See the output below for recovery details.' : '');
  // A workspace kept on its branch is the separate update notice (update-notice.js), not a refusal of this Update.
  const advanced = result?.repositories?.find(repo => repo.state === 'updated'), refused = result?.repositories?.filter(repo => repo.state === 'failed' && !repo.recoveryBlock) ?? [];
  const legacyTitle = failed && advanced && refused.length === 1
    ? `${advanced.role === 'core' ? 'Core' : 'Workspace'} updated; ${refused[0].role} needs attention` : '';
  // A clean success is one short line: the panel restarts by itself, so there is nothing left to ask or do.
  // Nothing new but still running old code (an earlier Update's restart is pending) keeps the detailed restart result.
  const restartPending = upToDate && result?.restartRequired === true;
  if (!running && !error && !failed && UPDATE_SUCCESS_TITLES.has(result?.title ?? 'Updated') && !refused.length && !restartPending) {
    // Only what moved: an unchanged repository adds nothing to the line.
    const changes = result?.repositories?.filter(repo => repo.state === 'updated').map(repo => {
      const label = (repo.roles ?? [repo.role]).map(role => role === 'core' ? 'Core' : 'Workspace').join('/');
      return `${label} ${repo.merged ? `merged origin/${repo.defaultBranch ?? 'main'} into ${repo.merged.branch}, ` : ''}${repo.from?.slice(0, 7) ?? 'unknown'} → ${repo.to?.slice(0, 7) ?? 'unknown'}`;
    });
    // The automatic restart was refused: the update itself succeeded, and Restart is the one thing left to do.
    if (job?.restartRefused) return { step: step.id, title: 'Updated, restart needed', progress: null, message: 'The panel could not restart by itself.' };
    return { step: step.id, title: upToDate || result?.title === 'Already up to date' ? 'Already up to date' : 'Updated successfully', progress: null,
      message: changes?.length ? `${changes.join(' · ')}.` : result?.summary?.split('\n')[0] || 'Core and workspace are current.', clean: true };
  }
  return {
    step: step.id,
    title: running ? 'Updating' : error ? 'Update needs attention' : result?.title || legacyTitle || (failed ? 'Update needs attention' : result?.restartRequired ? 'Updated, restart needed' : upToDate ? 'Already up to date' : 'Updated'),
    progress: running && !error ? { at: at + 1, total: UPDATE_STEPS.length } : null,
    message: error || (running ? `${doing}…`
      : repositoryLines?.length ? [...repositoryLines, ...(nextAction ? [nextAction] : [])].join('\n')
      : result?.summary || (job?.error ? failureSummary(job.error, `${step.title} failed: see the output below.`) : failed ? `${step.title} failed: see the output below.` : 'Update completed.')),
  };
}

const KEPT_REASONS: Record<string, string> = {
  'uncommitted-work': 'Update kept the workspace on its branch because it has uncommitted changes. Preserve them before switching branches.',
  'local-commits': 'Update did not switch the workspace because it found commits missing from the remote default branch.',
};

function updateProblems(result: RebuildJob['result']) {
  const repos = result?.repositories ?? [];
  // A workspace kept on its branch defers its plugin build by design; only an older panel fails an Update for it alone.
  const kept = repos.find(repo => repo.state === 'failed' && repo.recoveryBlock);
  return {
    kept,
    conflict: repos.find(repo => repo.blockingFiles?.length),
    refused: repos.find(repo => repo.state === 'failed' && !repo.recoveryBlock),
    pending: result?.steps?.filter(step => ['failed', 'deferred', 'pending-activation'].includes(step.state)
      && !(kept && step.id === 'workspace-build' && step.state === 'deferred')) ?? [],
  };
}

/**
 * Whether Retry can help a failed Update. Retry runs the same Update again, which keeps the workspace on its branch
 * again: offered for that alone, every press would reopen this same dialog.
 */
export function updateRetryHelps(job: RebuildJob | null | undefined, error = '') {
  const { kept, conflict, refused, pending } = updateProblems(job?.result);
  return !!error || !kept || !!conflict || !!refused || pending.length > 0;
}

/** A failed Update's visible summary and complete diagnostic block. Never reconstruct paths from the short title/log tail. */
export function updateFailureNotice(job: RebuildJob | null | undefined, error = '') {
  const result = job?.result;
  const { kept, conflict, refused, pending } = updateProblems(result);
  const where = refused ? repoLabel(refused).toLowerCase().replace('/', ' and ') : '';
  const summary: Record<string, string> = {
    fetch: `Could not fetch the ${where}. Check remote access, then retry.`,
    lfs: `Could not download files for the ${where}. Check remote access, then retry.`,
    pull: `Could not update the ${where} safely. Check its branch and local changes, then retry.`,
    check: `Could not check the ${where}. Review its Git status, then retry.`,
  };
  const diverged = refused?.step === 'fetch' && /\bbranches have diverged\b/i.test(refused.error ?? '');
  const advice = conflict && heldRefusal(conflict);
  const named = advice ? /save or undo that line/i.test(advice) ? 'Save or undo that line in each file, then retry.'
    : /resolve that commit yourself/i.test(advice) ? 'Resolve that commit yourself, then retry.' : 'Merge the default branch into it yourself, then retry.' : '';
  const message = advice ? `The ${repoLabel(conflict).toLowerCase().replace('/', ' and ')} was left as it is. ${named}`
    : conflict ? `Local changes in the ${repoLabel(conflict).toLowerCase().replace('/', ' and ')} would be overwritten. Reconcile them, then retry.`
    : diverged ? `The local and remote branches for the ${where} have diverged. Reconcile them, then retry.`
    : refused ? summary[refused.step ?? ''] || 'A repository could not be updated. Review the details, then retry.'
    : pending.length ? 'Some preparation could not finish. Resolve the listed steps, then retry.'
    : KEPT_REASONS[kept?.recoveryBlock ?? ''] ?? 'Update could not complete. Review the details, then retry.';
  const lines = updateDetails(result, error);
  if (!lines.length) lines.push(...(job?.lines?.length ? job.lines : [job?.error || 'No further output was reported.']));
  return { title: 'Update needs attention', message, details: lines.join('\n') };
}

/** The server's cancel contract (JOB_CANCEL_POLICY) publishes whether Cancel applies now and why not. */
export function cancellableJob(job: RebuildJob | null | undefined) {
  return job?.cancellable === true;
}

/** A finished Rebuild whose new host needs the panel restarted: dismissing its dialog restarts right away. */
export function restartsOnClose(job: RebuildJob | null | undefined) {
  return job?.kind === 'host-rebuild' && job.state === 'done' && !!(job.result?.restart || job.result?.restartRequired);
}

/** A successful Update that changed loaded code restarts the panel by itself; failures keep the dialog readable. */
export function autoRestartsAfter(job: RebuildJob | null | undefined): boolean {
  return job?.kind === 'update' && job.state === 'done' && job.result?.restartRequired === true;
}

/**
 * A successful Rebuild restarts the panel by itself whenever a restart is needed: its result asks for one, or the
 * panel's own code changed (`/api/panel` outdated). Failures and cancellations never restart.
 */
export function rebuildRestartsAfter(job: RebuildJob | null | undefined, { panelOutdated = false }: {panelOutdated?: boolean} = {}) {
  return job?.kind === 'host-rebuild' && job.state === 'done' && !job.cancelled && (restartsOnClose(job) || panelOutdated === true);
}
const panelOutdated = (origin: string) => fetch(new URL('/api/panel', origin), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(p => p?.outdated === true).catch(() => false);

/** A `Rebuild: <step>` job line as the dialog's short status: "Prepare application components…", or "Rebuild tracker…" for a plugin key. */
function rebuildStepText(line: string | undefined) {
  if (!line) return '';
  const text = line.slice('Rebuild:'.length).trim().replace(/…$/u, '');
  if (!text) return '';
  if (/^apps\b/u.test(text)) return 'Rebuild apps…';
  return /\s/u.test(text) ? `${text[0].toUpperCase()}${text.slice(1)}…` : `Rebuild ${text}…`;
}

/**
 * What a running Rebuild is doing now, named by its newest step: an app's build ("Build Ascendis…"), one of the
 * Rebuild's own steps, or a plugin; "Checking what changed…" while it has reported none. Never the host's name when only an
 * app builds.
 */
function runningStepText(lines: string[] = []) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = String(lines[i]);
    const app = /^(.+?): rebuilding \(/u.exec(line);
    if (app) return `Build ${app[1]}…`;
    if (line.startsWith('Rebuild:')) return rebuildStepText(line);
    if (line.startsWith('plugin ')) return `Build ${line.slice('plugin '.length)}…`;
  }
  return 'Checking what changed…';
}

const PIPELINE_STAGES = ['resolve', 'stage', 'verify', 'target'];
/**
 * The step a running job reports, as {at, total} for the dialog title: the package pipeline stage the job keeps (beyond its
 * trimmed lines), else one among its recent lines, or the latest counted install step (`Step X of Y: name`), which the job
 * also keeps as `counted` once long output pushes it out of the lines. Percentages and times are log output only, never
 * title progress. Null when the job reports no step of a known total.
 */
export function jobLineProgress(lines: string[] = [], stage: string | null = null, counted: string | null = null): {at: number; total: number} | null {
  const kept = stageProgress(stage);
  if (kept) return kept;
  for (let i = lines.length - 1, seen = 0; i >= 0 && seen < 20; i--, seen++) {
    const entered = /^pipeline: (resolve|stage|verify|target)(?:\s|$)/.exec(String(lines[i]));
    if (entered) return { at: PIPELINE_STAGES.indexOf(entered[1]) + 1, total: PIPELINE_STAGES.length };
    if (/^Step \d+ of \d+: /.test(String(lines[i]))) break;
  }
  const step = stepProgress(lines) ?? (counted ? stepProgress([counted]) : null);
  return step ? { at: step.at, total: step.total } : null;
}

/** What a cancelled job's window and pop-up say under Cancelled: how to pick the work up again. */
export function cancelledNote(job: RebuildJob): string {
  return job.kind === 'update' ? 'Stopped. Completed source changes stay on disk; retry Update to finish interrupted work.'
    : ['run', 'preview-run'].includes(job.kind ?? '') ? 'Stopped. Run again when ready.'
      : job.kind === 'packager-setup' || job.kind === 'desktop-setup' ? 'Press Install to try again.' : 'Stopped. Rebuild again when ready.';
}

export function rebuildPresentation(job: RebuildJob | null, error = ''): RebuildPresentation {
  const packageSetup = job?.kind === 'packager-setup', installs = packageSetup || job?.kind === 'desktop-setup';
  if (!error && job && cancelledJob(job)) return {
    state: 'failed', title: CANCELLED,
    // Under an install's title, the line names what was being installed.
    message: (installs && installedItem(job.title)) || cancelledNote(job), output: displayJobLines(job.lines).join('\n') || CANCELLED, running: false, succeeded: false, cancelled: true,
  };
  const running = !error && (!job || job.state === 'running' || job.state === 'queued');
  const failed = !!error || job?.state === 'failed';
  const setup = job?.kind === 'desktop-setup';
  const packageBuild = job?.kind === 'test-preparation' && /^Package build failed:\s*(.*)/i.exec(job.error ?? '');
  if (failed && packageBuild) {
    const reason = packageBuild[1].replace(/^\w+ \/api\/[^ ]+ answered \d+:\s*/i, '').split(/(?<=[.!?])\s/, 1)[0];
    return { state: 'failed', title: 'Package build failed', message: '', warning: failureSummary(reason, 'See the build log.'),
      output: displayJobLines(job?.lines).join('\n'), running: false, succeeded: false };
  }
  // Waiting in the queue behind another job: it starts by itself, and Cancel removes it.
  if (!error && job?.state === 'queued') return {
    state: 'running', title: 'Queued', message: queuedJobText(job) as string, // always set while the job is queued
    output: job.lines?.length ? displayJobLines(job.lines).join('\n') : 'Waiting to start…',
    progress: null, running: true, succeeded: false, queued: true,
  };
  if (job?.kind === 'update') {
    const phase = [...(job.lines ?? [])].reverse().find((line) => line.startsWith('plugin '));
    const update = updatePresentation(job, error, running, failed, phase);
    return {
      state: running ? 'running' : failed ? 'failed' : 'done',
      ...update,
      output: !running && job.result?.repositories ? '' : job.lines?.length ? displayJobLines(job.lines).join('\n') : error ? error : 'Waiting for output…',
      outputHidden: !running && !!job.result?.repositories,
      running,
      succeeded: !running && !failed && (!job?.result?.restartRequired || !!update.clean),
    };
  }
  const restart = setup && job?.result?.restartRequired === true;
  const panelRestart = !setup && (job?.result?.restart || job?.result?.restartRequired);
  const run = job?.kind === 'run' || job?.kind === 'preview-run';
  // Rebuild's apps step: an app that failed does not fail the Rebuild, but the dialog names it and stays open.
  const appsFailed = !running && !failed && job?.kind === 'host-rebuild' ? job?.result?.apps?.failed?.map(item => item.name) ?? [] : [];
  const appsRebuilt = job?.kind === 'host-rebuild' ? job?.result?.apps?.rebuilt?.length ?? 0 : 0;
  return {
    state: running ? 'running' : failed ? 'failed' : 'done',
    title: packageSetup ? INSTALL_TITLES[running ? 'running' : failed ? 'failed' : 'done']
      : appsFailed.length && !panelRestart ? 'Rebuilt, apps need attention' : panelRestart ? 'Restart needed' : run ? running ? 'Preparing to run' : failed ? 'Run needs attention' : 'Running' : setup ? restart && !running && !failed ? 'Restart required' : INSTALL_TITLES[running ? 'running' : failed ? 'failed' : 'done'] : running ? 'Rebuilding' : failed ? 'Rebuild failed' : 'Rebuilt',
    // A running install's line names only what it installs: its title already says Installing.
    message: error || (packageSetup ? running ? `${installedItem(job.title) || 'Package tools'}…` : failed ? failureSummary(job.error, 'See job output below.') : 'Package tool ready.'
      : setup ? running ? `${installedItem(job.title) || 'Desktop prerequisites'}…` : failed ? failureSummary(job.error, 'Review setup output and retry explicitly.') : restart ? 'Restart Windows when convenient, then refresh Desktop setup.' : 'Setup completed and readiness checks passed.' : running
      ? runningStepText(job?.lines)
      : failed ? failureSummary(job?.error, 'See build output below.')
      : appsFailed.length ? `The host is ready; ${appsFailed.join(', ')} could not be rebuilt. See the output below.`
      // A Rebuild that swapped plugin services in place (plugin-services-hot-reload) says so instead of restarting.
      : !panelRestart && job?.result?.pluginsReloaded?.length ? `The host and workspace plugins are ready${appsRebuilt ? `, and ${appsRebuilt === 1 ? 'one app was' : `${appsRebuilt} apps were`} rebuilt` : ''}. Plugin code loaded without a restart.` : `The host and workspace plugins are ready${appsRebuilt ? `, and ${appsRebuilt === 1 ? 'one app was' : `${appsRebuilt} apps were`} rebuilt` : ''}.`),
    output: job?.lines?.length ? displayJobLines(job.lines).join('\n')
      : error ? error : 'Waiting for build output…',
    progress: running ? jobLineProgress(job?.lines, job?.stage, job?.counted) : null,
    running,
    succeeded: !running && !failed && !restart && !panelRestart && !appsFailed.length,
  };
}

export function rebuildProgressDialog({document: documentRef = globalThis.document, storage = globalThis.localStorage, container = documentRef?.body, idPrefix = 'xrb'}: {document?: Document; storage?: Storage | null; container?: HTMLElement; idPrefix?: string} = {}): RebuildProgressController {
  if (!documentRef || !container) throw new Error('A document and container are required for rebuild progress');
  if (!/^[a-z][a-z0-9-]*$/.test(idPrefix)) throw new Error('A valid dialog ID prefix is required');
  const existing = controllers.get(container);
  if (existing) return existing;

  const dialog = documentRef.createElement('dialog');
  dialog.className = 'ds-dialog ds-progress-dialog ds-rebuild-dialog';
  dialog.dataset.dsRebuildDialog = '';
  dialog.setAttribute('aria-labelledby', `${idPrefix}-rebuilding-title`);
  dialog.setAttribute('aria-describedby', `${idPrefix}-rebuilding-message`);
  const disposeMarkup = requireConsoleViews().drawRebuildDialog(dialog, idPrefix, storage);
  // The markup this module draws always holds each of these nodes.
  const part = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector(selector) as T;
  const status = part('[data-ds-rebuild-status]');
  const title = part('[data-ds-rebuild-title]');
  const message = part('[data-ds-rebuild-message]');
  const warning = part('[data-ds-rebuild-warning]'), warningText = part('[data-ds-rebuild-warning] .item-message');
  const showWarning = (text?: string) => {
    warning.hidden = !text;
    warningText.textContent = text ?? '';
    message.hidden = !!text;
    dialog.setAttribute('aria-describedby', text ? warning.id : message.id);
  };
  const output = part('[data-ds-rebuild-output]');
  const actions = part('[data-ds-rebuild-actions]');
  const autoclose = part<HTMLInputElement>('[data-ds-rebuild-autoclose]');
  const copyBlock = part('.ds-copy-block');
  const close = part('[data-ds-rebuild-close]');
  let currentJob: RebuildJob | null = null, cancelPending = false, cancelError = '', restartOnClose = false, skipCloseRestart = false;
  // Keep the last owner even after dismissal: an older response must not reclaim a dialog a newer action used.
  let issued = 0, owner = 0;
  const defaultLogReader = (job: RebuildJob | null, fallback: string) => job?.lines?.length ? job.lines.join('\n') : fallback;
  let logReader: LogReader = defaultLogReader;
  const disposeCopy = installJobLogCopy(part('[data-ds-rebuild-copy]'), () => logReader(currentJob, output.textContent));
  let recovery: RebuildRecovery = {};
  const retry = part<HTMLButtonElement>('[data-ds-rebuild-retry]');
  const restart = part<HTMLButtonElement>('[data-ds-rebuild-restart]');
  const cancel = part<HTMLButtonElement>('[data-ds-rebuild-cancel]');
  const changes = part('[data-ds-rebuild-changes]');
  const updateButton = part<HTMLButtonElement>('[data-ds-rebuild-update]');
  const changesView = requireConsoleViews().drawUpdateChanges(changes);
  // While Update's review shows: what Update, Retry and dismissing do. Unset once a job draws in the dialog.
  let review: {handlers: ReviewHandlers} | null = null;
  const leaveReview = () => {
    if (!review) return;
    review = null;
    changes.hidden = updateButton.hidden = true;
    actions.hidden = false;
    dialog.classList.add('ds-rebuild-dialog');
    retry.classList.remove('primary');
  };
  updateButton.addEventListener('click', () => { void review?.handlers.update?.(); });
  cancel.addEventListener('click', async () => {
    if (!currentJob?.id || cancel.disabled) return;
    const id = currentJob.id, requestedBy = owner;
    cancelPending = true; cancelError = ''; cancel.disabled = true;
    try { await recovery.cancel?.(id); }
    catch (error) {
      if (owner !== requestedBy || currentJob?.id !== id) return;
      cancelPending = false; cancelError = `Could not cancel: ${(error as Error).message || error}. Try Cancel again.`;
      controller.render(currentJob);
    }
  });
  retry.addEventListener('click', () => { if (review) void review.handlers.retry?.(); else void recovery.retry?.(); });
  restart.addEventListener('click', () => { restartOnClose = false; dialog.close(); void recovery.restart?.(); });
  // Close, Escape and Autoclose all dismiss a rebuild that needs a restart; each one restarts immediately.
  // The close event arrives later: a close that asked for no restart is remembered until then, even if the dialog reopens.
  dialog.addEventListener('close', () => { if (skipCloseRestart) { skipCloseRestart = false; return; } if (dialog.open || !restartOnClose) return; restartOnClose = false; void recovery.restart?.(); });

  // Any close of a review (the corner X, Escape, Close) is a dismissal: it stops the read and starts nothing.
  dialog.addEventListener('close', () => { if (!review) return; const left = review; leaveReview(); left.handlers.dismiss?.(); });
  close.addEventListener('click', () => dialog.close());
  // The corner X (and Escape) only hides the dialog: the job keeps running and stays in Jobs.
  part('[data-ds-rebuild-x]').addEventListener('click', () => dialog.close());
  container.append(dialog);

  const controller: RebuildProgressController = {
    element: dialog,
    reserve() {
      const token = ++issued, owns = () => owner === token;
      let callbacks: RebuildRecovery = {}, readLog: LogReader = defaultLogReader;
      return {
        get open() { return owns() && dialog.open; },
        get hasOtherProgress() { return owner > token || dialog.open && !owns(); },
        setLogReader(read: Parameters<RebuildProgressController['setLogReader']>[0]) { readLog = read; if (owns()) controller.setLogReader(read); },
        setRecovery(next: RebuildRecovery) { callbacks = next; if (owns()) controller.setRecovery(next); },
        addRecovery(next: RebuildRecovery) { this.setRecovery({ ...callbacks, ...next }); },
        showReview(...args: Parameters<RebuildProgressController['showReview']>) {
          if (owner > token) return;
          owner = token;
          controller.showReview(...args);
        },
        show(...args: Parameters<RebuildProgressController['show']>) {
          if (owner > token) return; // A later action showed progress while this request was pending.
          owner = token;
          controller.setLogReader(readLog);
          controller.setRecovery(callbacks);
          controller.show(...args);
        },
        render(...args: Parameters<RebuildProgressController['render']>) { if (owns()) return controller.render(...args); },
        close(...args: Parameters<RebuildProgressController['close']>) { if (owns()) controller.close(...args); },
      };
    },
    setLogReader(callback: Parameters<RebuildProgressController['setLogReader']>[0]) { logReader = callback; },
    setRecovery(callbacks: RebuildRecovery) { recovery = callbacks; },
    /** Adds or replaces some callbacks, keeping the others (a Retry already set stays). */
    addRecovery(callbacks: RebuildRecovery) { recovery = { ...recovery, ...callbacks }; },
    /**
     * Update's review in this dialog: the list, then Update. With no list (while it checks, or with nothing to list) it is the
     * small progress dialog, a list makes it the full Update dialog, and each change of size eases. Closing it (the corner X,
     * Escape, Close) calls `handlers.dismiss`.
     */
    showReview(view: ReviewView, handlers: ReviewHandlers) {
      review = { handlers };
      currentJob = null; cancelPending = false; cancelError = '';
      const eased = easeDialogSize(dialog);
      status.dataset.state = view.state;
      setProgressTitle(title, view.title, null);
      message.textContent = view.message; message.style.whiteSpace = ''; message.title = view.message;
      showWarning();
      copyBlock.hidden = true;
      dialog.classList.toggle('ds-rebuild-dialog', view.groups.length > 0);
      changes.hidden = !view.groups.length; changesView.render(view.groups);
      actions.classList.remove('is-building');
      actions.hidden = !view.update && !view.retry && !view.close;
      autoclose.closest('label')!.hidden = true;
      cancel.hidden = restart.hidden = true;
      close.hidden = !view.close; close.classList.add('primary');
      retry.hidden = !view.retry; retry.classList.toggle('primary', view.retry === 'primary');
      updateButton.hidden = !view.update;
      if (!dialog.open) dialog.showModal(); else eased();
    },
    render(job: RebuildJob | null, error = '', showFailure = false): RebuildPresentation {
      // The review's list gives way to the job's log, which has its own height.
      const eased = review ? easeDialogSize(dialog) : null;
      leaveReview();
      const sameJob = !!job?.id && currentJob?.id === job.id;
      if (currentJob?.id !== job?.id) { cancelPending = false; cancelError = ''; }
      currentJob = job ?? null;
      const presentation = rebuildPresentation(job, error);
      if (job?.kind === 'update' && job.state === 'done' && job.result?.repositories?.some(repo => repo.held?.length) && recovery.held) {
        const wasOpen = dialog.open;
        this.close({ restart: false });
        if (wasOpen || showFailure) void recovery.held(job);
        return { ...presentation, sharedError: true };
      }
      if (job?.kind === 'update' && presentation.state === 'failed' && !presentation.cancelled) {
        const wasOpen = dialog.open;
        this.close({ restart: false });
        if (wasOpen || showFailure) showErrorDialog({ ...updateFailureNotice(job, error), retry: updateRetryHelps(job, error) ? recovery.retry : undefined, retryProgress: dialog,
          retryProgressOwner: () => owner, restart: job.result?.restartRequired === true ? recovery.restart : undefined }, { doc: documentRef, container });
        return { ...presentation, sharedError: true };
      }
      status.dataset.state = presentation.state;
      // Cancel only disables its button; leave the last active header intact while cleanup finishes.
      const keepHeader = sameJob && presentation.running && (cancelPending || !!job?.cancelling);
      if (!keepHeader) setProgressTitle(title, presentation.title, presentation.progress);
      if (cancelError || !keepHeader) message.textContent = cancelError || presentation.message;
      showWarning(presentation.warning);
      message.style.whiteSpace = job?.kind === 'update' ? 'pre-line' : '';
      copyBlock.hidden = output.hidden = !!presentation.outputHidden;
      message.title = message.textContent;
      // The whole log shows; it follows new lines only while scrolled to its end, with an arrow back to them otherwise.
      if (!sameJob) followLog(output).toEnd();
      followLog(output).show(presentation.output);
      actions.classList.toggle('is-building', presentation.running);
      restartOnClose = !presentation.running && restartsOnClose(job) && !!recovery.restart;
      if (restartOnClose) message.textContent = cancelError || (autoclose.checked ? 'Restarting the panel to load the rebuilt host…' : 'Close restarts the panel to load the rebuilt host.');
      restart.hidden = restartOnClose || presentation.running || job?.kind === 'desktop-setup' || !recovery.restart || !(job?.result?.restart || job?.result?.restartRequired);
      // Update restarts the panel by itself, so its dialog has no autoclose choice.
      autoclose.closest('label')!.hidden = job?.kind === 'update' || job?.kind === 'packager-setup';
      // The corner X closes the dialog in every state. A finished job also offers Close as its one clear action:
      // on success, or when closing restarts the panel; a failure keeps Retry or Restart instead.
      // Restart is the one action when shown; the corner ✕ still closes the dialog.
      close.hidden = presentation.running || !restart.hidden || !(presentation.succeeded || restartOnClose || job?.kind === 'packager-setup');
      close.classList.toggle('primary', restart.hidden);
      // Retry only for a job that failed or was cancelled: a success (even one that needs a restart) has nothing to retry.
      retry.hidden = presentation.running || !recovery.retry || !restart.hidden || presentation.state !== 'failed';
      const cancellable = presentation.running && cancellableJob(job) && !!job?.id && !!recovery.cancel;
      cancel.hidden = !presentation.running;
      cancel.disabled = !cancellable || cancelPending || !!job?.cancelling;
      // A job that cannot stop says why on its disabled Cancel.
      if (job?.cancelBlocked && presentation.running) cancel.dataset.tooltip = job.cancelBlocked; else delete cancel.dataset.tooltip;
      cancel.textContent = 'Cancel';
      // A Rebuild that needs a restart restarts by itself (never forcing; see followStartedJobInPlace), so autoclose does
      // not close it into the forcing close-time restart.
      if ((presentation.cancelled || presentation.succeeded && !restartOnClose && autoclose.checked && job?.kind !== 'update') && dialog.open) dialog.close();
      eased?.();
      return presentation;
    },
    show(job: RebuildJob | null = null, error = '') {
      const presentation = this.render(job, error, true);
      // A log drawn before its dialog opened has no height yet: it starts at its latest line once shown.
      if (!presentation.sharedError && !presentation.cancelled && !dialog.open) { dialog.showModal(); followLog(output).toEnd(); }
    },
    /** `restart: false` closes without the close-time restart (the caller restarts the panel itself). */
    close({ restart = true } = {}) { if (!restart && dialog.open) skipCloseRestart = true; if (dialog.open) dialog.close(); },
    dispose() { disposeCopy();changesView.dispose();disposeMarkup();dialog.remove();controllers.delete(container); },
  };
  controllers.set(container, controller);
  return controller;
}

/** Reserve before sending the request; an action owns the shared dialog only once it shows progress. */
export const reserveJobProgress = (): ReservedJobProgress => rebuildProgressDialog().reserve();
const progressNotice = (title: string, message: string, id: string = 'maintenance-progress-failed') => toast({ id, title, message, tone: 'warn' });

/** Cancel for the progress dialog: the server stops a cancellable job's process tree and ends it as cancelled. */
const cancelJob = (safe: string) => async (id: number) => {
  const response = await fetch(new URL(`/api/jobs/${id}/cancel`, safe), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Cancel failed (${response.status})`);
  }
};

/** Repeated actions share one pending check/start/follow operation, never a delayed follow-up job. */
function followJobInPlace(origin: string | undefined, route: string, placeholder: RebuildJob | null, options: JobInPlaceOptions, label: string, setupAction = 'Rebuild'): Promise<RebuildJob | null> {
  const safe = safePanelOrigin(origin);
  if (!safe) return Promise.reject(new Error('Invalid local panel origin'));
  if (maintenance.has(safe)) return maintenance.get(safe)!;
  const work = startAndFollowJob(safe, route, placeholder, options, label, setupAction).finally(() => {
    if (maintenance.get(safe) === work) maintenance.delete(safe);
  });
  maintenance.set(safe, work);
  return work;
}

/** Starts one maintenance job from a menu and follows it in the shared progress dialog. */
async function startAndFollowJob(origin: string | undefined, route: string, placeholder: RebuildJob | null, options: JobInPlaceOptions, label: string, setupAction: string): Promise<RebuildJob | null> {
  if (panelDocument()?.xrbPanelRestarting) return null;
  const safe = safePanelOrigin(origin);
  if (!safe) throw new Error('Invalid local panel origin');
  const progress = reserveJobProgress();
  progress.setLogReader((job, fallback) => readJobLog(safe, job, fallback));
  progress.setRecovery({
    retry: () => followJobInPlace(origin, route, placeholder, options, label, setupAction),
    cancel: cancelJob(safe),
    restart: async () => (await import('../shell/navigation.js')).restartPanelInPlace(safe),
    held: async job => {
      try { await (await import('./update-conflict-dialog.ts')).openUpdateConflict(safe, { ...options, job }); }
      catch (error) { progressNotice('Update needs attention', (error as Error).message || 'Run Update again.'); }
    },
  });
  // The panel queues an Update pressed while an app runs or starts or a Debug test holds the host, and that press opens no
  // dialog, not even until the answer arrives. Progress opens only if the panel answers with a started job (the app
  // stopped meanwhile).
  const waitsForApp = route === '/api/update' && !!panelDocument()?.xrbConsole?.appRunning;
  let started;
  try {
    if (!waitsForApp) progress.show(placeholder);
    let confirmedChecklist = false;
    if (!await desktopSetupBeforeRebuild(safe, { progress, onJob: options.onJob, action: setupAction,
      onChecklistConfirmed: () => { confirmedChecklist = true; } })) { progress.close(); return null; }
    if (panelDocument()?.xrbPanelRestarting) { progress.close({ restart: false }); return null; }
    // The setup installer can close its own progress. An explicit checklist confirmation starts a fresh action;
    // an ordinary ready preflight does not undo a person's earlier dismissal.
    if (confirmedChecklist && !waitsForApp) progress.show(placeholder);
    // Rebuild all asks the same route to prepare every entry, not only the stale ones.
    // The reviewed commits pin an Update to exactly what its review listed; Retry reuses them.
    const payload = options.all ? {all: true} : options.reviewed ? {reviewed: options.reviewed} : null;
    const response = await fetch(new URL(route, safe), payload ? {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(payload)} : {method: 'POST'});
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.error || `${label} failed (${response.status})`);
    // An Update pressed while an app runs is accepted and waits: the status bar says so; no dialog or notice.
    if (answer.queued) { progress.close({ restart: false }); return null; }
    started = answer;
    if (waitsForApp) progress.show(started); else progress.render(started);
    options.onJob?.(started);
  } catch (error) {
    // A restart racing preflight is not a failed build; the restart dialog owns recovery and fresh-document loading.
    if (panelDocument()?.xrbPanelRestarting || (error as Error | undefined)?.message === 'The panel is restarting') { progress.close({ restart: false }); return null; }
    const message = error instanceof Error ? error.message : String(error);
    if (progress.open) progress.render(placeholder, message);
    // A refused start has no job to inspect. Do not take focus back after dismissal or handoff.
    else progressNotice(`${label} could not start`, message, 'maintenance-start-failed');
    return null;
  }

  // This action already showed progress before preflight. If it was dismissed, keep it closed on job admission.
  if (options.onRetry) progress.addRecovery({ retry: options.onRetry });
  return followJobStatus(safe, started, options, progress);
}

/** Follow an automatically prepared Run in the same dialog as its rebuild steps. */
export async function followStartedJobInPlace(origin: string, started: RebuildJob, options: JobInPlaceOptions = {}): Promise<RebuildJob | null> {
  const safe = safePanelOrigin(origin);
  if (!safe) throw new Error('Invalid local panel origin');
  const progress = options.progress ?? reserveJobProgress();
  progress.setLogReader((job, fallback) => readJobLog(safe, job, fallback));
  if (options.onRetry) progress.setRecovery({ retry: options.onRetry, restart: async () => (await import('../shell/navigation.js')).restartPanelInPlace(safe) });
  // Keep Cancel when following a job the panel started itself (the Rebuild chip, a Run's rebuild steps).
  progress.addRecovery({ cancel: cancelJob(safe) });
  // A quiet follow shows its steps in the caller's own control and opens the dialog only when the job fails.
  if (!options.quiet) progress.show(started);
  return followJobStatus(safe, started, options, progress);
}

async function followJobStatus(safe: string, started: RebuildJob, options: JobInPlaceOptions, progress: JobProgressAction): Promise<RebuildJob | null> {
  const label = ['run', 'preview-run'].includes(started.kind ?? '') ? 'Run' : started.kind === 'update' ? 'Update' : started.kind === 'packager-setup' ? 'Setup' : 'Rebuild';
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (options.retired?.()) return null;
    try {
      const response = await fetch(new URL('/api/jobs', safe), {cache: 'no-store'});
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || `${label} status failed (${response.status})`);
      const job: RebuildJob | undefined = body.jobs?.find((candidate: RebuildJob) => candidate.id === started.id);
      if (!job) continue;
      if (options.retired?.()) return null;
      if (options.quiet && job.state === 'failed' && !job.cancelled && !progress.open) progress.show(job);
      else if (job.state === 'failed' && !job.cancelled && !progress.open) toast({ id: 'maintenance-progress-failed', title: `${label} needs attention`,
        message: jobFailureMessage(job), tone: 'err', action: { label: 'Show log', onClick: () => panelDocument()!.xrbConsole?.showJob(job.id) } });
      else progress.render(job);
      options.onJob?.(job);
      if (['done', 'failed', 'cancelled'].includes(job.state)) {
        options.onComplete?.(job);
        if (cancelledJob(job)) toast({title: CANCELLED, tone: 'info', message: cancelledNote(job)});
        // A visible Retry must not share the failed job's operation while a restart check is pending.
        if (job.state !== 'done' || job.cancelled) return job;
        announceUpdateNotice(job, { origin: safe });
        if (autoRestartsAfter(job)) {
          // The originating panel owns Update activation even if this page reloads or closes.
          panelDocument()?.xrbStatusBar?.noteRestartingUpdate(job);
          progress.close({ restart: false });
        } else if (job.kind === 'host-rebuild' && rebuildRestartsAfter(job, { panelOutdated: restartsOnClose(job) || await panelOutdated(safe) })) {
          const wasOpen = progress.open;
          progress.close({ restart: false });
          let told = false;
          const outcome: {refused?: string} | undefined = await (await import('../shell/navigation.js')).restartPanelWhenIdle(safe, {onWaiting: (reason?: string) => {
            if (told) return; told = true;
            toast({title: 'Restarts when the panel is idle', tone: 'info', message: reason || 'Current work is still running.'});
          }});
          if (outcome?.refused) {
            if (wasOpen && !progress.hasOtherProgress) progress.show({...job, restartRefused: outcome.refused});
            else progressNotice('Restart needed', outcome.refused);
          }
        }
        return job;
      }
    } catch (error) {
      if (options.retired?.()) return null;
      if (panelDocument()?.xrbPanelRestarting || (error as Error | undefined)?.message === 'The panel is restarting') { progress.close({ restart: false }); return null; }
      const message = error instanceof Error ? error.message : String(error);
      if (progress.open) progress.render(started, message);
      else progressNotice(`${label} needs attention`, message);
      return null;
    }
  }
  if (options.retired?.()) return null;
  const message = `The ${label.toLowerCase()} is taking longer than expected.`;
  if (progress.open) progress.render(started, message);
  else progressNotice(`${label} needs attention`, message);
  return null;
}

/** Rebuild: prepares what is missing or outdated. With `all: true`, Rebuild all: every entry from zero, same dialog and job. */
export function rebuildHostInPlace(origin: string | undefined = globalThis.location?.origin, options: JobInPlaceOptions = {}): Promise<RebuildJob | null> {
  return followJobInPlace(origin, '/api/host/rebuild', null, options, 'Rebuild');
}

/** Update: report the core, fast-forward the workspace, pull LFS content, rebuild. Git refusals arrive as the job error. */
export async function updateInPlace(origin: string | undefined = globalThis.location?.origin, options: JobInPlaceOptions = {}): Promise<RebuildJob | null> {
  const safe = safePanelOrigin(origin);
  if (!safe) throw new Error('Invalid local panel origin');
  const held = maintenance.get(safe), closed = reviews.get(safe);
  if (held && !closed?.closed()) return held;
  // A review's dialog is already closed but its close event has not arrived: that close is the dismissal.
  if (held) { closed!.dismiss(); await held; }
  const response = await fetch(new URL('/api/update/conflict', safe), { cache: 'no-store' }).catch(() => null);
  if (response?.ok) {
    const review = await response.json();
    // The held-files dialog's controller is what callers have always received here.
    return (await import('./update-conflict-dialog.ts')).openUpdateConflict(safe, { ...options, review }) as unknown as RebuildJob;
  }
  const work = reviewUpdate(safe, origin, options).finally(() => { if (maintenance.get(safe) === work) maintenance.delete(safe); });
  maintenance.set(safe, work);
  return work;
}

/** The Update review each panel origin has open, so a repeat Update after its close is not taken for the same review. */
const reviews = new Map<string, {dismiss: () => void; closed: () => boolean}>();
const UPDATE_PLACEHOLDER = (): RebuildJob => ({kind: 'update', state: 'running', lines: []});

/**
 * Update first lists what it would bring and starts only on the primary Update, pinned to the commits listed. The dialog
 * stays until that press, or until the corner X or Escape, which stop the read and change nothing. A panel that does not
 * serve the list (an older server) updates at once, as before. When the panel has the list its Update badge waited for
 * (`ready`), the dialog opens on it at once and reads origin again quietly; otherwise it checks first.
 */
async function reviewUpdate(safe: string, origin: string | undefined, options: JobInPlaceOptions): Promise<RebuildJob | null> {
  const listed = await fetch(new URL('/api/update/incoming', safe), {cache: 'no-store'}).catch(() => null);
  if (!listed?.ok) return startAndFollowJob(safe, '/api/update', UPDATE_PLACEHOLDER(), options, 'Update', 'Update');
  let last: (IncomingReadRecord & {ready?: boolean}) | null = await listed.json().catch(() => null);
  const progress = reserveJobProgress();
  return new Promise<RebuildJob | null>(resolve => {
    let reading: AbortController | null = null, read: IncomingReadRecord | null = null, starting = false;
    const draw = (phase: 'checking' | 'result', error = '') => progress.showReview(reviewPresentation({phase, read, cached: last, error}), handlers);
    // A quiet check keeps the list on screen while it reads and replaces it only with an answer that read a checkout, so a
    // refresh that fails leaves the list as it was.
    const check = async ({quiet = false} = {}) => {
      reading?.abort();
      const mine = reading = new AbortController();
      if (!quiet) { read = null; draw('checking'); }
      try {
        const response = await fetch(new URL('/api/update/incoming', safe), {method: 'POST', signal: mine.signal});
        const body = await response.json().catch(() => null);
        if (mine.signal.aborted) return;
        if (!response.ok) throw new Error(body?.error || `The check failed (${response.status})`);
        if (quiet && !(body as IncomingReadRecord | null)?.repositories?.some(repo => repo.state === 'ok')) return;
        last = read = body;
        draw('result');
      } catch (error) {
        if (mine.signal.aborted || quiet) return;
        draw('result', error instanceof Error ? error.message : String(error));
      }
    };
    const handlers = {
      retry: () => check(),
      // Closing a review stops the read (the server ends its Git processes) and changes nothing.
      dismiss() { if (starting) return; reading?.abort(); resolve(null); },
      update() {
        if (!read || starting) return;
        starting = true;
        // Update lands the list on screen: a quiet refresh still reading stops, and the job waits for its Git to end.
        reading?.abort();
        // An Update that queues behind a running app opens no dialog, so this one closes as the press is made.
        if (panelDocument()?.xrbConsole?.appRunning) progress.close({restart: false});
        resolve(startAndFollowJob(safe, '/api/update', UPDATE_PLACEHOLDER(), {...options, reviewed: reviewedCommits(read)}, 'Update', 'Update'));
      },
    };
    reviews.set(safe, {dismiss: handlers.dismiss, closed: () => !starting && !progress.open});
    if (last?.ready) { read = last; draw('result'); void check({quiet: true}); }
    else void check();
  }).finally(() => reviews.delete(safe));
}
