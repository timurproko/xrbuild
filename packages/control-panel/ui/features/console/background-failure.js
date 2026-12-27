// The failed jobs the panel's background keeper started itself. The status bar shows one Build failed item and one toast
// for them; a click retries. Nothing else about background work is shown: while it succeeds it is only in Jobs and Logs.
import { jobFailureMessage } from '../../shared/job-lines.js';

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

/** The toast's sentence for one failed job. */
export const failureMessage = jobFailureMessage;

/** The button explains the retry; technical details stay in Jobs and Logs. */
export const failureTooltip = failures => failures.length ? 'Click to try again. The build runs in the background.' : '';
