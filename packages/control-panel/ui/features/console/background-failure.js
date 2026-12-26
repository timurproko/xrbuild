// The failed jobs the panel's background keeper started itself. The status bar shows one Build failed item and one toast
// for them; a click retries. Nothing else about background work is shown: while it succeeds it is only in Jobs and Logs.
import { failureSummary } from '../../shared/job-lines.js';

const ACTIVE = ['queued', 'running'];

/**
 * The failed background jobs that nothing has answered since, oldest first. A later job of the same kind and app answers a
 * failure when it is running or done and has the same title (the keeper's retry) or is a person's own (their Rebuild);
 * a person's finished Rebuild answers every earlier failure, because it rebuilds whatever was out of date.
 */
export function failedBackgroundJobs(jobs) {
  const list = [...jobs].filter(job => job && Number.isInteger(job.id)).sort((a, b) => a.id - b.id);
  return list.filter(job => {
    if (!job.background || job.state !== 'failed' || job.cancelled) return false;
    return !list.some(later => later.id > job.id && (
      later.kind === 'host-rebuild' && !later.background && later.state === 'done'
      || later.kind === job.kind && (later.projectId ?? null) === (job.projectId ?? null) && (later.title === job.title || !later.background)
        && (later.state === 'done' || ACTIVE.includes(later.state))));
  });
}

/** What a job built, from its title: "Background: build Ascendis" names Ascendis. */
export const backgroundPiece = job => String(job?.title ?? '').replace(/^Background:\s*/i, '').replace(/^build\s+/i, '') || 'An app';

/** The toast's sentence for one failed job. */
export const failureMessage = job => `${backgroundPiece(job)} could not be built: ${failureSummary(job?.error, 'See the job output in Jobs.')}`;

/** The item's tooltip: every failed piece, then what a click does. */
export function failureTooltip(failures) {
  if (!failures.length) return '';
  const names = [...new Set(failures.map(backgroundPiece))].join(', ');
  return `${names} could not be built. Click to try again; the panel builds it in the background.`;
}
