// Startup and preparation pages serve this shared identity rule directly before the panel's module loader exists.
type JobIdentity = { id?: unknown; instance?: unknown; kind?: string; title?: string; queuedMs?: number | null; startedMs?: number | null };

/** A numeric ID is a row number, not a job identity across panel restarts. */
export function sameJobInstance(a: JobIdentity | null | undefined, b: JobIdentity | null | undefined): boolean {
  if (!a || !b || a.id !== b.id) return false;
  if (a.instance || b.instance) return !!a.instance && a.instance === b.instance;
  // Older panels and fixtures may omit the stable identity. Still reject a known conflicting job.
  const aTime = a.queuedMs ?? a.startedMs, bTime = b.queuedMs ?? b.startedMs;
  return !(a.kind && b.kind && a.kind !== b.kind || a.title && b.title && a.title !== b.title || aTime && bTime && aTime !== bTime);
}
