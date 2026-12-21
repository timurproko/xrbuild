// One framework-neutral host rebuild dialog for Control Panel, Plugins Manager and registered tools.
import {iconSvg, sentenceText, setProgressTitle, stepProgress} from './design-system.js';
import {desktopSetupBeforeRebuild} from './desktop-setup.js';
import {showErrorDialog} from './error-dialog.js';
import {followLog, installJobLogCopy, readJobLog} from './job-log.js';
import {toast} from './toast.js';
import {displayJobLines, failureSummary, queuedJobText, stageProgress} from './job-lines.js';

export const REBUILD_AUTOCLOSE_KEY = 'panel.rebuildAutoclose';
const controllers = new WeakMap();
// Reserve the whole interaction, including slow prerequisite checks, before another click can queue work.
const maintenance = new Map();

function storedAutoclose(storage) {
  try { return storage?.getItem(REBUILD_AUTOCLOSE_KEY) === '1'; } catch { return false; }
}
function saveAutoclose(storage, checked) {
  try { storage?.setItem(REBUILD_AUTOCLOSE_KEY, checked ? '1' : '0'); } catch { /* Storage can be unavailable in a restricted tool page. */ }
}
function safePanelOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port
      && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
  } catch { return null; }
}

const commitCount = (n) => `${n} commit${n === 1 ? '' : 's'}`;
function agoText(ms, now) {
  const s = (now - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} ago`;
  return `${Math.floor(days / 7)} weeks ago`;
}

/** Cached status only: a successful explicit Update is what establishes fresh default-branch equality. */
export function updateTooltip(status, now = Date.now()) {
  if (!status) return '';
  const {core, workspace} = status;
  const describe = (repo, label) => {
    if (!repo) return '';
    if (repo.sameAsCore) return 'Workspace: same checkout as core; updated once.';
    if (!repo.available) return `${label}: ${repo.reason ?? 'needs attention.'}`;
    if (repo.ahead && repo.behind) return `${label}: local and cached upstream histories have diverged; reconcile them manually before updating.`;
    if (repo.unfinished) return `${label}: the last update did not finish; run Update again.`;
    const checked = repo.checkedMs ? `, checked ${agoText(repo.checkedMs, now)}` : ', not fetched yet';
    return `${label}: ${repo.behind ? `${commitCount(repo.behind)} behind` : 'no missing commits in'} cached ${repo.upstream || 'upstream'}${checked}.`;
  };
  return [describe(core, 'Core'), describe(workspace, 'Workspace')].filter(Boolean).join(' ');
}

/** Update steps, in order, as announced by `step <id>` job lines. */
export const UPDATE_STEPS = Object.freeze([
  Object.freeze({id: 'check', title: 'Check', message: 'Check core and workspace'}),
  Object.freeze({id: 'fetch', title: 'Fetch', message: 'Fetch latest changes'}),
  Object.freeze({id: 'lfs', title: 'LFS', message: 'Download LFS files'}),
  Object.freeze({id: 'pull', title: 'Pull', message: 'Apply latest changes'}),
  Object.freeze({id: 'setup', title: 'Dependencies', message: 'Install core dependencies'}),
  Object.freeze({id: 'rebuild', title: 'Rebuild', message: 'Rebuild'}),
]);

const UPDATE_SUCCESS_TITLES = new Set(['Updated', 'Updated, restart needed', 'Already up to date']);
function updatePresentation(job, error, running, failed, phase) {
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
  const advanced = result?.repositories?.find(repo => repo.state === 'updated'), refused = result?.repositories?.filter(repo => repo.state === 'failed') ?? [];
  const legacyTitle = failed && advanced && refused.length === 1
    ? `${advanced.role === 'core' ? 'Core' : 'Workspace'} updated; ${refused[0].role} needs attention` : '';
  // A clean success is one short line: the panel restarts by itself, so there is nothing left to ask or do.
  // Nothing new but still running old code (an earlier Update's restart is pending) keeps the detailed restart result.
  const restartPending = upToDate && result?.restartRequired === true;
  if (!running && !error && !failed && UPDATE_SUCCESS_TITLES.has(result?.title ?? 'Updated') && !refused.length && !restartPending) {
    // Only what moved: an unchanged repository adds nothing to the line.
    const changes = result?.repositories?.filter(repo => repo.state === 'updated').map(repo => {
      const label = (repo.roles ?? [repo.role]).map(role => role === 'core' ? 'Core' : 'Workspace').join('/');
      return `${label} ${repo.from?.slice(0, 7) ?? 'unknown'} → ${repo.to?.slice(0, 7) ?? 'unknown'}`;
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

/** A failed Update's visible summary and complete diagnostic block. Never reconstruct paths from the short title/log tail. */
export function updateFailureNotice(job, error = '') {
  const result = job?.result, repos = result?.repositories ?? [];
  const label = repo => (repo.roles ?? [repo.role]).map(role => role === 'core' ? 'Core' : 'Workspace').join('/');
  const pending = result?.steps?.filter(step => ['failed', 'deferred', 'pending-activation'].includes(step.state)) ?? [];
  const conflict = repos.find(repo => repo.blockingFiles?.length), refused = repos.find(repo => repo.state === 'failed');
  const where = refused ? label(refused).toLowerCase().replace('/', ' and ') : '';
  const summary = {
    fetch: `Could not fetch the ${where}. Check remote access, then retry.`,
    lfs: `Could not download files for the ${where}. Check remote access, then retry.`,
    pull: `Could not update the ${where} safely. Check its branch and local changes, then retry.`,
    check: `Could not check the ${where}. Review its Git status, then retry.`,
  };
  const diverged = refused?.step === 'fetch' && /\bbranches have diverged\b/i.test(refused.error ?? '');
  const recovery = {
    'uncommitted-work': 'Update kept the workspace on its branch because it has uncommitted changes. Preserve them before switching branches.',
    'local-commits': 'Update did not switch the workspace because it found commits missing from the remote default branch.',
  };
  const message = conflict ? `Local changes in the ${label(conflict).toLowerCase().replace('/', ' and ')} would be overwritten. Reconcile them, then retry.`
    : recovery[refused?.recoveryBlock] ? recovery[refused.recoveryBlock]
    : diverged ? `The local and remote branches for the ${where} have diverged. Reconcile them, then retry.`
    : refused ? summary[refused.step] || 'A repository could not be updated. Review the details, then retry.'
    : pending.length ? 'Some preparation could not finish. Resolve the listed steps, then retry.'
    : 'Update could not complete. Review the details, then retry.';
  const lines = repos.flatMap(repo => {
    const revision = repo.state === 'up-to-date' ? 'already up to date' : `${repo.from ?? 'unknown'} → ${repo.to ?? 'unknown'}`;
    const problem = repo.blockingFiles?.length ? 'local changes would be overwritten' : repo.error?.replace(/^\w+:\s*(?:Core|Workspace):\s*/i, '');
    return [`${label(repo)}: ${revision}${problem ? `; ${problem}` : ''}`,
      ...(repo.blockingFiles ?? []).map(file => `  ${JSON.stringify(file)}`),
      ...(repo.retained?.length ? ['  Kept local defaults:', ...repo.retained.map(file => `  ${JSON.stringify(file)}`)] : [])];
  });
  for (const step of pending) lines.push(`Pending: ${step.label} (${step.state})${step.reason ? ` — ${step.reason}` : ''}`);
  if (result?.restartRequired) lines.push('Restart to load updated code.');
  if (error) lines.push(error);
  if (!lines.length) lines.push(...(job?.lines?.length ? job.lines : [job?.error || 'No further output was reported.']));
  return { title: 'Update needs attention', message, details: lines.join('\n') };
}

/** The server's cancel contract (JOB_CANCEL_POLICY) publishes whether Cancel applies now and why not. */
export function cancellableJob(job) {
  return job?.cancellable === true;
}

/** A finished Rebuild whose new host needs the panel restarted: dismissing its dialog restarts right away. */
export function restartsOnClose(job) {
  return job?.kind === 'host-rebuild' && job.state === 'done' && !!(job.result?.restart || job.result?.restartRequired);
}

/** A successful Update that changed loaded code restarts the panel by itself; failures keep the dialog readable. */
export function autoRestartsAfter(job) {
  return job?.kind === 'update' && job.state === 'done' && job.result?.restartRequired === true;
}

/**
 * A successful Rebuild restarts the panel by itself whenever a restart is needed: its result asks for one, or the
 * panel's own code changed (`/api/panel` outdated). Failures and cancellations never restart.
 */
export function rebuildRestartsAfter(job, { panelOutdated = false } = {}) {
  return job?.kind === 'host-rebuild' && job.state === 'done' && !job.cancelled && (restartsOnClose(job) || panelOutdated === true);
}
const panelOutdated = (origin) => fetch(new URL('/api/panel', origin), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(p => p?.outdated === true).catch(() => false);

/** A `Rebuild: <step>` job line as the dialog's short status: "Prepare application components…", or "Rebuild tracker…" for a plugin key. */
function rebuildStepText(line) {
  if (!line) return '';
  const text = line.slice('Rebuild:'.length).trim().replace(/…$/u, '');
  if (!text) return '';
  return /\s/u.test(text) ? `${text[0].toUpperCase()}${text.slice(1)}…` : `Rebuild ${text}…`;
}

const PIPELINE_STAGES = ['resolve', 'stage', 'verify', 'target'];
/**
 * The step a running job reports, as {at, total} for the dialog title: the package pipeline stage the job keeps (beyond its
 * trimmed lines), else one among its recent lines, or the latest counted install step (`Step X of Y: name`). Percentages and times are log output only,
 * never title progress. Null when the job reports no step of a known total.
 */
export function jobLineProgress(lines = [], stage = null) {
  const kept = stageProgress(stage);
  if (kept) return kept;
  for (let i = lines.length - 1, seen = 0; i >= 0 && seen < 20; i--, seen++) {
    const entered = /^pipeline: (resolve|stage|verify|target)(?:\s|$)/.exec(String(lines[i]));
    if (entered) return { at: PIPELINE_STAGES.indexOf(entered[1]) + 1, total: PIPELINE_STAGES.length };
    if (/^Step \d+ of \d+: /.test(String(lines[i]))) break;
  }
  const step = stepProgress(lines);
  return step ? { at: step.at, total: step.total } : null;
}

export function rebuildPresentation(job, error = '') {
  if (!error && (job?.cancelled || job?.state === 'cancelled')) return {
    state: 'failed', title: job.kind === 'update' ? 'Update cancelled' : job.kind === 'desktop-setup' ? 'Setup cancelled' : ['run', 'preview-run'].includes(job.kind) ? 'Run cancelled' : 'Rebuild cancelled',
    message: job.error || 'Cancelled', output: displayJobLines(job.lines).join('\n') || 'Cancelled', running: false, succeeded: false, cancelled: true,
  };
  const running = !error && (!job || job.state === 'running' || job.state === 'queued');
  const failed = !!error || job?.state === 'failed';
  const setup = job?.kind === 'desktop-setup';
  // Waiting in the queue behind another job: it starts by itself, and Cancel removes it.
  if (!error && job?.state === 'queued') return {
    state: 'running', title: 'Queued', message: queuedJobText(job), output: job.lines?.length ? displayJobLines(job.lines).join('\n') : 'Waiting to start…',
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
  const phase = [...(job?.lines ?? [])].reverse().find((line) => line.startsWith('plugin '));
  // Rebuild's apps step: an app that failed does not fail the Rebuild, but the dialog names it and stays open.
  const appsFailed = !running && !failed && job?.kind === 'host-rebuild' ? job?.result?.apps?.failed?.map(item => item.name) ?? [] : [];
  const appsRebuilt = job?.kind === 'host-rebuild' ? job?.result?.apps?.rebuilt?.length ?? 0 : 0;
  return {
    state: running ? 'running' : failed ? 'failed' : 'done',
    title: appsFailed.length && !panelRestart ? 'Rebuilt, apps need attention' : panelRestart ? 'Restart needed' : run ? running ? 'Preparing to run' : failed ? 'Run needs attention' : 'Running' : setup ? running ? 'Installing desktop prerequisites' : failed ? 'Setup failed' : restart ? 'Restart required' : 'Setup complete' : running ? 'Rebuilding' : failed ? 'Rebuild failed' : 'Rebuilt',
    message: error || (setup ? running ? sentenceText(job.title || 'Installing desktop prerequisites').replace(/\.$/u, '…') : failed ? failureSummary(job.error, 'Review setup output and retry explicitly.') : restart ? 'Restart Windows when convenient, then refresh Desktop setup.' : 'Setup completed and readiness checks passed.' : running
      ? rebuildStepText([...(job?.lines ?? [])].reverse().find(line => line.startsWith('Rebuild:'))) || `Build ${phase ? phase.slice('plugin '.length) : 'app-host'}…`
      : failed ? failureSummary(job?.error, 'See build output below.')
      : appsFailed.length ? `The host is ready; ${appsFailed.join(', ')} could not be rebuilt. See the output below.`
      // A Rebuild that swapped plugin services in place (plugin-services-hot-reload) says so instead of restarting.
      : !panelRestart && job?.result?.pluginsReloaded?.length ? `The host and workspace plugins are ready${appsRebuilt ? `, and ${appsRebuilt === 1 ? 'one app was' : `${appsRebuilt} apps were`} rebuilt` : ''}. Plugin code loaded without a restart.` : `The host and workspace plugins are ready${appsRebuilt ? `, and ${appsRebuilt === 1 ? 'one app was' : `${appsRebuilt} apps were`} rebuilt` : ''}.`),
    output: job?.lines?.length ? displayJobLines(job.lines).join('\n')
      : error ? error : 'Waiting for build output…',
    progress: running ? jobLineProgress(job?.lines, job?.stage) : null,
    running,
    succeeded: !running && !failed && !restart && !panelRestart && !appsFailed.length,
  };
}

export function rebuildProgressDialog({document: documentRef = globalThis.document, storage = globalThis.localStorage, container = documentRef?.body, idPrefix = 'xrb'} = {}) {
  if (!documentRef || !container) throw new Error('A document and container are required for rebuild progress');
  if (!/^[a-z][a-z0-9-]*$/.test(idPrefix)) throw new Error('A valid dialog ID prefix is required');
  const existing = controllers.get(container);
  if (existing) return existing;

  const dialog = documentRef.createElement('dialog');
  dialog.className = 'xrb-dialog xrb-progress-dialog xrb-rebuild-dialog';
  dialog.dataset.xrbRebuildDialog = '';
  dialog.setAttribute('aria-labelledby', `${idPrefix}-rebuilding-title`);
  dialog.setAttribute('aria-describedby', `${idPrefix}-rebuilding-message`);
  dialog.innerHTML = `<div class="xrb-progress-status"><span class="xrb-progress-status-icon" data-xrb-rebuild-status data-state="running" aria-hidden="true">
    <span class="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
    <span class="xrb-progress-check">${iconSvg('check-circle')}</span>
    <span class="xrb-progress-error">${iconSvg('error-circle')}</span>
  </span><div><h3 id="${idPrefix}-rebuilding-title" data-xrb-rebuild-title>Rebuilding</h3>
    <p id="${idPrefix}-rebuilding-message" class="muted" data-xrb-rebuild-message role="status">Starting update…</p></div>
    <button type="button" data-xrb-rebuild-x class="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)">${iconSvg('close')}</button></div>
  <div class="xrb-copy-block"><button type="button" class="xrb-icon-button xrb-copy-action" data-xrb-rebuild-copy aria-label="Copy job log">${iconSvg('copy')}</button>
    <pre class="log" data-xrb-rebuild-output aria-label="Build output">Waiting for build output…</pre></div>
  <div class="row ask-buttons is-building" data-xrb-rebuild-actions><label class="toggle"><input type="checkbox" data-xrb-rebuild-autoclose> Autoclose on finish</label><span class="spacer"></span>
    <button type="button" class="action-button" data-xrb-rebuild-cancel disabled>Cancel</button>
    <button type="button" class="action-button" data-xrb-rebuild-retry hidden>Retry</button>
    <button type="button" class="action-button primary" data-xrb-rebuild-restart hidden>Restart</button>
    <button type="button" class="action-button primary" data-xrb-rebuild-close data-away-safe>Close</button>
  </div>`;
  const status = dialog.querySelector('[data-xrb-rebuild-status]');
  const title = dialog.querySelector('[data-xrb-rebuild-title]');
  const message = dialog.querySelector('[data-xrb-rebuild-message]');
  const output = dialog.querySelector('[data-xrb-rebuild-output]');
  const actions = dialog.querySelector('[data-xrb-rebuild-actions]');
  const autoclose = dialog.querySelector('[data-xrb-rebuild-autoclose]');
  const copyBlock = dialog.querySelector('.xrb-copy-block');
  const close = dialog.querySelector('[data-xrb-rebuild-close]');
  let currentJob = null, cancelPending = false, cancelError = '', restartOnClose = false, skipCloseRestart = false;
  // Keep the last owner even after dismissal: an older response must not reclaim a dialog a newer action used.
  let issued = 0, owner = 0;
  const defaultLogReader = (job, fallback) => job?.lines?.length ? job.lines.join('\n') : fallback;
  let logReader = defaultLogReader;
  const disposeCopy = installJobLogCopy(dialog.querySelector('[data-xrb-rebuild-copy]'), () => logReader(currentJob, output.textContent));
  let recovery = {};
  const retry = dialog.querySelector('[data-xrb-rebuild-retry]');
  const restart = dialog.querySelector('[data-xrb-rebuild-restart]');
  const cancel = dialog.querySelector('[data-xrb-rebuild-cancel]');
  cancel.addEventListener('click', async () => {
    if (!currentJob?.id || cancel.disabled) return;
    const id = currentJob.id, requestedBy = owner;
    cancelPending = true; cancelError = ''; cancel.disabled = true;
    try { await recovery.cancel?.(id); }
    catch (error) {
      if (owner !== requestedBy || currentJob?.id !== id) return;
      cancelPending = false; cancelError = `Could not cancel: ${error.message || error}. Try Cancel again.`;
      controller.render(currentJob);
    }
  });
  retry.addEventListener('click', () => { void recovery.retry?.(); });
  restart.addEventListener('click', () => { restartOnClose = false; dialog.close(); void recovery.restart?.(); });
  // Close, Escape and Autoclose all dismiss a rebuild that needs a restart; each one restarts immediately.
  // The close event arrives later: a close that asked for no restart is remembered until then, even if the dialog reopens.
  dialog.addEventListener('close', () => { if (skipCloseRestart) { skipCloseRestart = false; return; } if (dialog.open || !restartOnClose) return; restartOnClose = false; void recovery.restart?.(); });

  autoclose.checked = storedAutoclose(storage);
  autoclose.addEventListener('change', () => saveAutoclose(storage, autoclose.checked));
  close.addEventListener('click', () => dialog.close());
  // The corner X (and Escape) only hides the dialog: the job keeps running and stays in Jobs.
  dialog.querySelector('[data-xrb-rebuild-x]').addEventListener('click', () => dialog.close());
  container.append(dialog);

  const controller = {
    element: dialog,
    reserve() {
      const token = ++issued, owns = () => owner === token;
      let callbacks = {}, readLog = defaultLogReader;
      return {
        get open() { return owns() && dialog.open; },
        get hasOtherProgress() { return owner > token || dialog.open && !owns(); },
        setLogReader(read) { readLog = read; if (owns()) controller.setLogReader(read); },
        setRecovery(next) { callbacks = next; if (owns()) controller.setRecovery(next); },
        addRecovery(next) { this.setRecovery({ ...callbacks, ...next }); },
        show(...args) {
          if (owner > token) return; // A later action showed progress while this request was pending.
          owner = token;
          controller.setLogReader(readLog);
          controller.setRecovery(callbacks);
          controller.show(...args);
        },
        render(...args) { if (owns()) return controller.render(...args); },
        close(...args) { if (owns()) controller.close(...args); },
      };
    },
    setLogReader(callback) { logReader = callback; },
    setRecovery(callbacks) { recovery = callbacks; },
    /** Adds or replaces some callbacks, keeping the others (a Retry already set stays). */
    addRecovery(callbacks) { recovery = { ...recovery, ...callbacks }; },
    render(job, error = '', showFailure = false) {
      const sameJob = !!job?.id && currentJob?.id === job.id;
      if (currentJob?.id !== job?.id) { cancelPending = false; cancelError = ''; }
      currentJob = job ?? null;
      const presentation = rebuildPresentation(job, error);
      if (job?.kind === 'update' && presentation.state === 'failed' && !presentation.cancelled) {
        const wasOpen = dialog.open;
        this.close({ restart: false });
        if (wasOpen || showFailure) showErrorDialog({ ...updateFailureNotice(job, error), retry: recovery.retry, retryProgress: dialog,
          retryProgressOwner: () => owner, restart: job.result?.restartRequired === true ? recovery.restart : undefined }, { doc: documentRef, container });
        return { ...presentation, sharedError: true };
      }
      status.dataset.state = presentation.state;
      // Cancel only disables its button; leave the last active header intact while cleanup finishes.
      const keepHeader = sameJob && presentation.running && (cancelPending || !!job?.cancelling);
      if (!keepHeader) setProgressTitle(title, presentation.title, presentation.progress);
      if (cancelError || !keepHeader) message.textContent = cancelError || presentation.message;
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
      autoclose.closest('label').hidden = job?.kind === 'update';
      // The corner X closes the dialog in every state. A finished job also offers Close as its one clear action:
      // on success, or when closing restarts the panel; a failure keeps Retry or Restart instead.
      // Restart is the one action when shown; the corner ✕ still closes the dialog.
      close.hidden = presentation.running || !restart.hidden || !(presentation.succeeded || restartOnClose);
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
      return presentation;
    },
    show(job = null, error = '') {
      const presentation = this.render(job, error, true);
      // A log drawn before its dialog opened has no height yet: it starts at its latest line once shown.
      if (!presentation.sharedError && !presentation.cancelled && !dialog.open) { dialog.showModal(); followLog(output).toEnd(); }
    },
    /** `restart: false` closes without the close-time restart (the caller restarts the panel itself). */
    close({ restart = true } = {}) { if (!restart && dialog.open) skipCloseRestart = true; if (dialog.open) dialog.close(); },
    dispose() { disposeCopy();dialog.remove();controllers.delete(container); },
  };
  controllers.set(container, controller);
  return controller;
}

/** Reserve before sending the request; an action owns the shared dialog only once it shows progress. */
export const reserveJobProgress = () => rebuildProgressDialog().reserve();
const progressNotice = (title, message, id = 'maintenance-progress-failed') => toast({ id, title, message, tone: 'warn' });

/** Cancel for the progress dialog: the server stops a cancellable job's process tree and ends it as cancelled. */
const cancelJob = (safe) => async (id) => {
  const response = await fetch(new URL(`/api/jobs/${id}/cancel`, safe), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Cancel failed (${response.status})`);
  }
};

/** Repeated actions share one pending check/start/follow operation, never a delayed follow-up job. */
function followJobInPlace(origin, route, placeholder, options, label, setupAction = 'Rebuild') {
  const safe = safePanelOrigin(origin);
  if (!safe) return Promise.reject(new Error('Invalid local panel origin'));
  if (maintenance.has(safe)) return maintenance.get(safe);
  const work = startAndFollowJob(safe, route, placeholder, options, label, setupAction).finally(() => {
    if (maintenance.get(safe) === work) maintenance.delete(safe);
  });
  maintenance.set(safe, work);
  return work;
}

/** Starts one maintenance job from a menu and follows it in the shared progress dialog. */
async function startAndFollowJob(origin, route, placeholder, options, label, setupAction) {
  if (globalThis.document?.xrbPanelRestarting) return null;
  const safe = safePanelOrigin(origin);
  if (!safe) throw new Error('Invalid local panel origin');
  const progress = reserveJobProgress();
  progress.setLogReader((job, fallback) => readJobLog(safe, job, fallback));
  progress.setRecovery({
    retry: () => followJobInPlace(origin, route, placeholder, options, label, setupAction),
    cancel: cancelJob(safe),
    restart: async () => (await import('./navigation.js')).restartPanelInPlace(safe),
  });
  let started;
  try {
    progress.show(placeholder);
    let confirmedChecklist = false;
    if (!await desktopSetupBeforeRebuild(safe, { progress, onJob: options.onJob, action: setupAction,
      onChecklistConfirmed: () => { confirmedChecklist = true; } })) { progress.close(); return null; }
    if (globalThis.document?.xrbPanelRestarting) { progress.close({ restart: false }); return null; }
    // The setup installer can close its own progress. An explicit checklist confirmation starts a fresh action;
    // an ordinary ready preflight does not undo a person's earlier dismissal.
    if (confirmedChecklist) progress.show(placeholder);
    // Rebuild all asks the same route to prepare every entry, not only the stale ones.
    const response = await fetch(new URL(route, safe), options.all ? {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({all: true})} : {method: 'POST'});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `${label} failed (${response.status})`);
    started = body;
    progress.render(started);
    options.onJob?.(started);
  } catch (error) {
    // A restart racing preflight is not a failed build; the restart dialog owns recovery and fresh-document loading.
    if (globalThis.document?.xrbPanelRestarting || error?.message === 'The panel is restarting') { progress.close({ restart: false }); return null; }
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
export async function followStartedJobInPlace(origin, started, options = {}) {
  const safe = safePanelOrigin(origin);
  if (!safe) throw new Error('Invalid local panel origin');
  const progress = options.progress ?? reserveJobProgress();
  progress.setLogReader((job, fallback) => readJobLog(safe, job, fallback));
  if (options.onRetry) progress.setRecovery({ retry: options.onRetry, restart: async () => (await import('./navigation.js')).restartPanelInPlace(safe) });
  // Keep Cancel when following a job the panel started itself (the Rebuild chip, a Run's rebuild steps).
  progress.addRecovery({ cancel: cancelJob(safe) });
  progress.show(started);
  return followJobStatus(safe, started, options, progress);
}

async function followJobStatus(safe, started, options, progress) {
  const label = ['run', 'preview-run'].includes(started.kind) ? 'Run' : started.kind === 'update' ? 'Update' : 'Rebuild';
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    try {
      const response = await fetch(new URL('/api/jobs', safe), {cache: 'no-store'});
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || `${label} status failed (${response.status})`);
      const job = body.jobs?.find((candidate) => candidate.id === started.id);
      if (!job) continue;
      if (job.state === 'failed' && !job.cancelled && !progress.open) progressNotice(`${label} needs attention`, job.error || `See Jobs for ${label.toLowerCase()} output.`);
      else progress.render(job);
      options.onJob?.(job);
      if (['done', 'failed', 'cancelled'].includes(job.state)) {
        options.onComplete?.(job);
        if (job.cancelled || job.state === 'cancelled') toast({title: job.error || `${label} cancelled`, tone: 'info',
          message: job.kind === 'update' ? 'Stopped. Completed source changes stay on disk; retry Update to finish interrupted work.' : label === 'Run' ? 'Stopped. Run again when ready.' : 'Stopped. Rebuild again when ready.'});
        // A visible Retry must not share the failed job's operation while a restart check is pending.
        if (job.state !== 'done' || job.cancelled) return job;
        if (autoRestartsAfter(job)) {
          // The originating panel owns Update activation even if this page reloads or closes.
          progress.close({ restart: false });
        } else if (job.kind === 'host-rebuild' && rebuildRestartsAfter(job, { panelOutdated: restartsOnClose(job) || await panelOutdated(safe) })) {
          const wasOpen = progress.open;
          progress.close({ restart: false });
          let told = false;
          const outcome = await (await import('./navigation.js')).restartPanelWhenIdle(safe, {onWaiting: (reason) => {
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
      if (globalThis.document?.xrbPanelRestarting || error?.message === 'The panel is restarting') { progress.close({ restart: false }); return null; }
      const message = error instanceof Error ? error.message : String(error);
      if (progress.open) progress.render(started, message);
      else progressNotice(`${label} needs attention`, message);
      return null;
    }
  }
  const message = `The ${label.toLowerCase()} is taking longer than expected.`;
  if (progress.open) progress.render(started, message);
  else progressNotice(`${label} needs attention`, message);
  return null;
}

/** Rebuild: prepares what is missing or outdated. With `all: true`, Rebuild all: every entry from zero, same dialog and job. */
export function rebuildHostInPlace(origin = globalThis.location?.origin, options = {}) {
  return followJobInPlace(origin, '/api/host/rebuild', null, options, 'Rebuild');
}

/** Update: report the core, fast-forward the workspace, pull LFS content, rebuild. Git refusals arrive as the job error. */
export function updateInPlace(origin = globalThis.location?.origin, options = {}) {
  return followJobInPlace(origin, '/api/update', {kind: 'update', state: 'running', lines: []}, options, 'Update', 'Update');
}
