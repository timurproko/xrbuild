// A real background failure gets one toast. Its full output stays in Jobs, even when a retry repeats the error.
import { jobFailureMessage } from '../../shared/models/job-lines.ts';
import { toast } from '../../design-system/enhancers/toast.js';

const scopeOf = job => JSON.stringify([job.kind, job.projectId ?? null]);
const pieceOf = job => `${scopeOf(job)}\0${job.title}`;
const diagnosticLine = /\berror(?:\s+[A-Z]+\d+)?\s*:|\bTS\d+:|^\s*\[ERROR\]/i;
const fingerprint = job => JSON.stringify([job.failureCode, job.error, [...new Set((job.lines ?? [])
  .filter(line => diagnosticLine.test(line)).map(line => line.trim()))].sort().slice(0, 10)]);

/** Remember diagnostics per piece until it builds successfully. Running retries and superseded attempts do not clear them. */
export function backgroundFailureReporter(announce) {
  const failures = new Map();
  return (job, previous) => {
    if (job.state === 'done') {
      if (job.background) failures.delete(pieceOf(job));
      else if (job.kind === 'host-rebuild') failures.clear();
      else for (const key of failures.keys()) if (key.startsWith(`${scopeOf(job)}\0`)) failures.delete(key);
      return;
    }
    // A failed job with no earlier state on this page came in the catch-up a stream gets for every job when it opens before
    // the jobs read answers (console.ts connect): it ended before this page saw it, and stays in Jobs.
    if (!job.background || job.state !== 'failed' || job.cancelled || job.superseded || job.failureCode === 'inputs-changed' || !previous || previous.state === 'failed') return;
    const piece = pieceOf(job), error = fingerprint(job), seen = failures.get(piece) ?? new Set();
    if (seen.has(error)) return;
    seen.add(error);
    if (seen.size > 64) seen.delete(seen.values().next().value);
    failures.set(piece, seen);
    if (failures.size > 128) failures.delete(failures.keys().next().value);
    announce(job);
  };
}

export const watchBackgroundFailures = (doc, drawer) => drawer.onJob(backgroundFailureReporter(job => toast({
  id: `background-failed-${job.id}`, title: 'Build failed', message: jobFailureMessage(job), tone: 'err',
  action: { label: 'Open logs', onClick: () => drawer.showJob(job.id) },
}, doc)));
