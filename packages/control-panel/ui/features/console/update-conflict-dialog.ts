import type { ConflictModel, ConflictLine } from './update-conflict-view.tsx';
import type { HeldReview } from '../../../src/update-held-review.ts';
import type { JobProgressAction, RebuildJob } from './rebuild-dialog.js';
import { readJobLog } from '../../design-system/enhancers/job-log.js';
import { requireConsoleViews } from './console-views.js';
import { dismissHeldNotice, heldJobForReview, showHeldNotice } from './update-notice.js';
import { followStartedJobInPlace, updateInPlace } from './rebuild-dialog.js';

type ConflictJob = RebuildJob & { queuedMs?: number; startedMs?: number };
type ConflictDocument = Document & { xrbConsole?: { onJob(callback: (job: ConflictJob) => void): () => void } };
type Controller = { focus(): void; element: HTMLDialogElement };
const openDialogs = new WeakMap<Document, Controller>();
const finished = (job: ConflictJob | null) => ['done', 'failed', 'cancelled'].includes(job?.state ?? '');

async function json<T>(origin: string, route: string, options: RequestInit): Promise<T> {
  const response = await fetch(new URL(route, origin), options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not review the Update.');
  return body as T;
}

/** Opens only for a review the server can still prove matches the held files. */
export async function openUpdateConflict(origin: string, { job = null, review: supplied = null, onJob, onComplete, doc = document as ConflictDocument }: {
  job?: ConflictJob | null; review?: HeldReview | null; onJob?: (job: RebuildJob) => void; onComplete?: (job: RebuildJob) => void; doc?: ConflictDocument;
} = {}): Promise<Controller> {
  const existing = openDialogs.get(doc);
  if (existing) { existing.focus(); return existing; }
  let review = supplied ?? await json<HeldReview>(origin, '/api/update/conflict', { cache: 'no-store' });
  job = await heldJobForReview(origin, review, doc) ?? job;
  const opened = openDialogs.get(doc);
  if (opened) return opened;
  const dialog = doc.createElement('dialog');
  dialog.className = 'ds-dialog ds-update-conflict';
  dialog.dataset.dsUpdateConflict = '';
  doc.body.append(dialog);
  let closed = false, logRead = 0, unsubscribe: (() => void) | null = null, started = false;
  const core = job?.result?.repositories?.find(repo => repo.role === 'core');
  const coreText = core?.state === 'up-to-date' ? 'Core is up to date. ' : core?.state === 'updated' ? 'Core was updated. ' : core?.state === 'failed' ? 'Core needs attention. ' : '';
  const model: ConflictModel = { files: review.files, revision: review.token, incoming: `origin/${review.defaultBranch}`, mode: 'held',
    description: `${coreText}Your copies of these workspace files and origin/${review.defaultBranch} change the same lines, so Update left them as they are.`,
    log: job?.lines?.join('\n') || 'No Update log is available.' };
  const paint = () => {
    // Chrome gives a close request without new user activation (a second Escape, or a page never clicked) no cancelable
    // cancel event, so only closedby keeps a busy Update, and the person watching it, on screen.
    if (model.mode === 'busy') dialog.setAttribute('closedby', 'none'); else dialog.removeAttribute('closedby');
    view.render({ ...model }); dialog.setAttribute('aria-labelledby', dialog.querySelector('h3')?.id || '');
  };
  const updateLog = (next: ConflictJob) => {
    const reading = ++logRead;
    void readJobLog(origin, next, model.log).then(log => { if (!closed && reading === logRead) { model.log = log; paint(); } }).catch(() => {});
  };
  const close = () => { if (!closed && model.mode !== 'busy') dialog.close(); };
  const replan = async () => {
    model.step = 'Checking the changed files…'; paint();
    try {
      const next = await json<{ review: HeldReview | null; lines: string[] }>(origin, '/api/update/conflict/replan', { method: 'POST' });
      if (closed) return;
      if (!next.review) {
        model.mode = 'held'; close();
        void updateInPlace(origin, { onJob, onComplete });
        return;
      }
      started = false; review = next.review; model.revision = review.token; model.files = review.files; model.incoming = `origin/${review.defaultBranch}`; model.mode = 'held'; model.blocked = false;
      model.description = `The files or remote changed. Review the current conflicts with origin/${review.defaultBranch}.`;
      model.log = `${model.log}\n${next.lines.join('\n')}`; paint();
      showHeldNotice(job, doc, origin);
    } catch (error) {
      if (!closed) { model.mode = 'held'; model.blocked = true; model.notice = (error as Error).message || 'Could not safely replan Update.'; paint(); }
    }
  };
  const watch = async (next: ConflictJob) => {
    if (started || closed) return;
    started = true; unsubscribe?.(); unsubscribe = null;
    const progress: JobProgressAction = {
      get hasOtherProgress() { return false; },
      get open() { return !closed && dialog.open; },
      setLogReader() {}, setRecovery() {}, addRecovery() {}, close() {},
      show(value) { this.render(value ?? null); },
      render(value, error = '') {
        if (!value) return undefined;
        if (closed) return undefined;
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
        return undefined;
      },
    };
    await followStartedJobInPlace(origin, next, { progress, quiet: true, onJob, onComplete });
  };
  const handlers = {
    cancel: close,
    async diff(file: string): Promise<ConflictLine[]> {
      const params = new URLSearchParams(model.mode === 'done' ? { ref: model.backup ?? '', file } : { token: review.token, file });
      const route = model.mode === 'done' ? '/api/update/conflict/backup-diff' : '/api/update/conflict/diff';
      return (await json<{ lines: ConflictLine[] }>(origin, `${route}?${params}`, { cache: 'no-store' })).lines;
    },
    async update() {
      if (model.mode !== 'held' || model.blocked) return;
      model.mode = 'busy'; model.step = 'Saving your copies in Git…'; model.notice = ''; paint();
      dismissHeldNotice(doc);
      const requested = Date.now();
      unsubscribe = doc.xrbConsole?.onJob(candidate => {
        if (candidate.kind === 'update' && (candidate.queuedMs ?? candidate.startedMs ?? 0) >= requested - 1000) void watch(candidate);
      }) ?? null;
      try {
        const result = await json<ConflictJob & { queued?: boolean }>(origin, '/api/update/conflict', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: review.token }) });
        if (result.queued) { model.step = 'Waiting for the app to stop…'; paint(); }
        else void watch(result);
      } catch (error) {
        unsubscribe?.(); unsubscribe = null;
        model.mode = 'held'; model.blocked = true; model.notice = (error as Error).message || 'Close this window and run Update again.'; paint();
        // The panel refused to start it, so the choice still waits.
        showHeldNotice(job, doc, origin);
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
