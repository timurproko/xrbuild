/** XR Build Dev on the connected Quest, as Headset reads it. */
type Runtime = { installed: boolean; reason?: string; unverified?: true };

/**
 * Why XR Build Dev on the Quest is not ready in a way its Prerequisites row's Install or Update cannot fix, with the fix;
 * null when it is ready, or Install or Update is the fix.
 */
export function runtimeBlock(runtime: Runtime | null | undefined): string | null {
  if (!runtime?.reason) return null;
  return runtime.unverified ? `${runtime.reason}. Install what is missing under Headset setup` : runtime.reason;
}
