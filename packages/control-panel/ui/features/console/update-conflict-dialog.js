import { readJobLog } from '../../design-system/enhancers/job-log.js';
import { requireConsoleViews } from './console-views.js';
import { followStartedJobInPlace } from './rebuild-dialog.js';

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
  const review = supplied ?? await json(origin, '/api/update/conflict', { cache: 'no-store' });
  if (openDialogs.has(doc)) return openDialogs.get(doc);
  const dialog = doc.createElement('dialog');
  dialog.className = 'ds-dialog ds-update-conflict';
  dialog.dataset.dsUpdateConflict = '';
  doc.body.append(dialog);
  let current = job, closed = false, logRead = 0, unsubscribe = null, started = false;
  const model = { files: review.files, mode: 'held', description: `Your copies clash with origin/${review.defaultBranch}. Review the files before updating.`,
    log: job?.lines?.join('\n') || 'No Update log is available.' };
  const paint = () => { view.render({ ...model }); dialog.setAttribute('aria-labelledby', dialog.querySelector('h3')?.id || ''); };
  const updateLog = next => {
    current = next;
    const reading = ++logRead;
    void readJobLog(origin, next, model.log).then(log => { if (!closed && reading === logRead) { model.log = log; paint(); } }).catch(() => {});
  };
  const close = () => { if (!closed && model.mode !== 'busy') dialog.close(); };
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
            model.description = 'The update is complete. Your saved copies are kept in the workspace Git data.';
          } else {
            model.mode = 'held'; model.blocked = true;
            model.notice = value.error || 'The update did not finish. Close this window and run Update again.';
          }
        } else model.step = value.step ? `Update: ${value.step}…` : 'Saving your copies…';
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
      model.mode = 'busy'; model.step = 'Saving your copies…'; model.notice = ''; paint();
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
