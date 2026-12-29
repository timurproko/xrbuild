import { readJobLog } from '../../design-system/enhancers/job-log.js';
import { requireConsoleViews } from './console-views.js';
import { heldJobForReview } from './update-notice.js';
import { followStartedJobInPlace, updateInPlace } from './rebuild-dialog.js';

const openDialogs = new WeakMap();
const finished = job => ['done', 'failed', 'cancelled'].includes(job?.state);

async function json(origin, route, options) {
  const response = await fetch(new URL(route, origin), options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not review the Update.');
  return body;
}

/** Opens only for a review the server can still prove matches the held files. */
export async function openUpdateConflict(origin, { job = null, review: supplied = null, onJob, onComplete, doc = document } = {}) {
  const existing = openDialogs.get(doc);
  if (existing) { existing.focus(); return existing; }
  let review = supplied ?? await json(origin, '/api/update/conflict', { cache: 'no-store' });
  job = await heldJobForReview(origin, review, doc) ?? job;
  if (openDialogs.has(doc)) return openDialogs.get(doc);
  const dialog = doc.createElement('dialog');
  dialog.className = 'ds-dialog ds-update-conflict';
  dialog.dataset.dsUpdateConflict = '';
  doc.body.append(dialog);
  let current = job, closed = false, logRead = 0, unsubscribe = null, started = false;
  const core = job?.result?.repositories?.find(repo => repo.role === 'core');
  const coreText = core?.state === 'up-to-date' ? 'Core is up to date. ' : core?.state === 'updated' ? 'Core was updated. ' : core?.state === 'failed' ? 'Core needs attention. ' : '';
  const model = { files: review.files, revision: review.token, incoming: `origin/${review.defaultBranch}`, mode: 'held',
    description: `${coreText}Your copies of these workspace files and origin/${review.defaultBranch} change the same lines, so Update left them as they are.`,
    log: job?.lines?.join('\n') || 'No Update log is available.' };
  const paint = () => { view.render({ ...model }); dialog.setAttribute('aria-labelledby', dialog.querySelector('h3')?.id || ''); };
  const updateLog = next => {
    current = next;
    const reading = ++logRead;
    void readJobLog(origin, next, model.log).then(log => { if (!closed && reading === logRead) { model.log = log; paint(); } }).catch(() => {});
  };
  const close = () => { if (!closed && model.mode !== 'busy') dialog.close(); };
  const replan = async () => {
    model.step = 'Checking the changed files…'; paint();
    try {
      const next = await json(origin, '/api/update/conflict/replan', { method: 'POST' });
      if (closed) return;
      if (!next.review) {
        model.mode = 'held'; close();
        void updateInPlace(origin, { onJob, onComplete });
        return;
      }
      started = false; review = next.review; model.revision = review.token; model.files = review.files; model.incoming = `origin/${review.defaultBranch}`; model.mode = 'held'; model.blocked = false;
      model.description = `The files or remote changed. Review the current conflicts with origin/${review.defaultBranch}.`;
      model.log = `${model.log}\n${next.lines.join('\n')}`; paint();
    } catch (error) {
      if (!closed) { model.mode = 'held'; model.blocked = true; model.notice = error.message || 'Could not safely replan Update.'; paint(); }
    }
  };
  const watch = async next => {
    if (started || closed) return;
    started = true; unsubscribe?.(); unsubscribe = null;
    const progress = {
      get open() { return !closed && dialog.open; },
      setLogReader() {}, addRecovery() {}, close() {},
      show(value) { this.render(value); },
      render(value, error = '') {
        if (closed) return;
        if (error) { model.mode = 'held'; model.blocked = true; model.notice = error; }
        else if (finished(value)) {
          const saved = value.result?.repositories?.find(repo => repo.heldBackup)?.heldBackup;
          if (value.state === 'done' && saved && !value.result?.repositories?.some(repo => repo.held?.length)) {
            model.mode = 'done'; model.backup = saved.ref;
            const subject = model.files.length === 1 ? 'The file now matches' : model.files.length === 2 ? 'Both files now match' : `All ${model.files.length} files now match`;
            model.description = `${subject} origin/${review.defaultBranch}. Your copies were saved in Git first.`;
          } else {
            const problem = value.result?.repositories?.find(repo => repo.role === 'workspace')?.error || value.error || '';
            if (/^(?:Held (?:files|update)|Workspace changed|Remote (?:default branch|update) changed|Merge conflicts changed|Conflicting files changed).*plan Update again/i.test(problem)) {
              void replan();
            } else {
              model.mode = 'held'; model.blocked = true;
              model.notice = problem || 'The update did not finish. Close this window and run Update again.';
            }
          }
        } else model.step = value.step ? `Update: ${value.step}…` : 'Saving your copies in Git…';
        paint(); updateLog(value);
      },
    };
    await followStartedJobInPlace(origin, next, { progress, quiet: true, onJob, onComplete });
  };
  const handlers = {
    cancel: close,
    async diff(file) {
      const params = new URLSearchParams(model.mode === 'done' ? { ref: model.backup, file } : { token: review.token, file });
      const route = model.mode === 'done' ? '/api/update/conflict/backup-diff' : '/api/update/conflict/diff';
      return (await json(origin, `${route}?${params}`, { cache: 'no-store' })).lines;
    },
    async update() {
      if (model.mode !== 'held' || model.blocked) return;
      model.mode = 'busy'; model.step = 'Saving your copies in Git…'; model.notice = ''; paint();
      const requested = Date.now();
      unsubscribe = doc.xrbConsole?.onJob(candidate => {
        if (candidate.kind === 'update' && (candidate.queuedMs ?? candidate.startedMs ?? 0) >= requested - 1000) void watch(candidate);
      }) ?? null;
      try {
        const result = await json(origin, '/api/update/conflict', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: review.token }) });
        if (result.queued) { model.step = 'Waiting for the app to stop…'; paint(); }
        else void watch(result);
      } catch (error) {
        unsubscribe?.(); unsubscribe = null;
        model.mode = 'held'; model.blocked = true; model.notice = error.message || 'Close this window and run Update again.'; paint();
      }
    },
  };
  const view = requireConsoleViews().drawUpdateConflict(dialog, model, handlers);
  dialog.setAttribute('aria-labelledby', dialog.querySelector('h3')?.id || '');
  dialog.addEventListener('cancel', event => { if (model.mode === 'busy') event.preventDefault(); });
  dialog.addEventListener('close', () => { closed = true; unsubscribe?.(); view.dispose(); dialog.remove(); openDialogs.delete(doc); }, { once: true });
  const controller = { focus() { dialog.focus(); }, element: dialog };
  openDialogs.set(doc, controller);
  dialog.showModal();
  if (job) updateLog(job);
  return controller;
}
