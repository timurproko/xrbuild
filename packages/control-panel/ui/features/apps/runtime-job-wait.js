import { sameJobInstance } from '../../shared/models/job-lines.ts';

const FINISHED = ['done', 'failed', 'cancelled'];

/**
 * Follows one install job until it is over, whatever happens to the page's copy of it. Jobs / Clear finished removes a
 * finished job from the page before this loop may have read its end, and a restarted panel has no such job or reuses its
 * number; waiting on the page's copy alone then never ends and the Install button stays disabled.
 * Resolves with `outcome`: a final job state, `restarted` (another job holds the number) or `gone` (the panel no longer
 * has the job, so its result is unknown and only a fresh status read can tell).
 */
export async function awaitRuntimeJob(job, { jobs, fetchJob, sleep }) {
  const known = jobs.get(job.id);
  let latest = sameJobInstance(job, known) ? known : job;
  while (!FINISHED.includes(latest.state)) {
    await sleep(300);
    const live = jobs.get(job.id);
    if (live) {
      if (!sameJobInstance(job, live)) return { outcome: 'restarted', latest };
      latest = live;
      continue;
    }
    // Only the panel's own "no such job" ends the wait; an unreachable panel is not an answer, so keep asking.
    let stored;
    try { stored = await fetchJob(job.id); } catch (error) {
      if (error?.status === 404) return { outcome: 'gone', latest };
      continue;
    }
    if (!sameJobInstance(job, stored)) return { outcome: 'restarted', latest };
    latest = stored;
  }
  return { outcome: latest.state, latest };
}
