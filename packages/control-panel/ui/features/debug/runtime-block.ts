import type { HeadsetStatus } from '../../../src/headset-adb.ts';

/** Why XR Build Dev cannot be used on the connected Quest, with the fix; null when it can or the panel has not read it yet. */
export function runtimeBlock(status: HeadsetStatus | null): string | null {
  const runtime = status?.quest ? status.runtime : undefined;
  if (!runtime) return null;
  if (runtime.unverified) return `${runtime.reason}. Open Headset Setup and install what is missing, then refresh.`;
  if (runtime.reason) return `${runtime.reason}. Reinstall XR Build Dev under Headset.`;
  return runtime.installed ? null : 'XR Build Dev is not installed on this Quest. Install it under Headset.';
}
