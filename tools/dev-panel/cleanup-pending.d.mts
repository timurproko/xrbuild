import type { CleanupRetryExecutor } from '@xr-build/control-panel/dev';
export const cleanupExecutors: Record<string, CleanupRetryExecutor>;
export function cleanupPending(args?: readonly string[], options?: { core?: string; env?: NodeJS.ProcessEnv; out?: (line: string) => void; executors?: Record<string, CleanupRetryExecutor> }): Promise<number>;
export function devSandboxRetry(identityHome: string): CleanupRetryExecutor;
