// Strict type fixture for PlatformWrite (platform-state.d.ts), compiled by platform-state-types.test.ts. Every
// expect-error directive below must stay an error: an unused one fails the compile.
import type { PlatformNormalWrite, PlatformRebaseWrite, PlatformSavesState, PlatformWrite, RequestId } from '../../ui/shared/models/platform-state.js';

const normal: PlatformNormalWrite = { surface: 'display', choice: 'host:', requests: ['p1'], queued: null, rebasing: null };
const rebase: PlatformRebaseWrite = { surface: 'display', choice: 'host:', requests: ['p1'], queued: { surface: 'display', choice: 'webxr:', requests: ['p3'] }, rebasing: 'webxr:', carried: ['p2'] };
export const writes: PlatformSavesState = { writes: { a: normal, b: rebase } };

/** The rebase's carried receipts are reachable once `rebasing` narrows the write. */
export function settledByRebase(write: PlatformWrite): readonly RequestId[] {
  if (write.rebasing === null) return write.requests;
  const carried: readonly RequestId[] = write.carried;
  const choice: string = write.rebasing;
  return choice ? [...write.requests, ...carried] : write.requests;
}

// @ts-expect-error a rebase write carries its receipts
export const missingCarried: PlatformRebaseWrite = { surface: 'display', choice: 'host:', requests: [], queued: null, rebasing: 'webxr:' };
// @ts-expect-error a write that is not rebasing carries nothing
export const strayCarried: PlatformWrite = { surface: 'display', choice: 'host:', requests: [], queued: null, rebasing: null, carried: ['p2'] };
export function unnarrowed(write: PlatformWrite): readonly RequestId[] {
  // @ts-expect-error carried is only known after narrowing to a rebase
  const carried: readonly RequestId[] = write.carried;
  return carried;
}
