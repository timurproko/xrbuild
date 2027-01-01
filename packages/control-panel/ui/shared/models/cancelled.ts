/** What a job's window and its pop-up say once Cancel stopped the job, the same for every kind of job. */
export const CANCELLED = 'Cancelled';

/** Whether Cancel stopped this job; its window then reads Cancelled, never a success. */
export const cancelledJob = (job: { state?: string; cancelled?: boolean } | null | undefined): boolean => job?.state === 'cancelled' || !!job?.cancelled;
