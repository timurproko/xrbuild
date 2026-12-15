export function launchDevelopment(args?: readonly string[], options?: { core?: string }): Promise<void>;
export function waitForDevelopmentReady(options: {
  port: number; pid: number; workspace: string; signal?: AbortSignal; intervalMs?: number; fetchImpl?: typeof fetch;
}): Promise<boolean>;
export function scheduleDevelopmentCleanup(options: {
  root: string; managedRoot: string; invocation: string; identityHome?: string; protect?: readonly string[]; ledger?: string; signal?: AbortSignal; log?: (line: string) => void;
}): Promise<void>;
