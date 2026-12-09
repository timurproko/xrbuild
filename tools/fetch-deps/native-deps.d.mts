export function coreNativeDepsDir(repo: string): string;
export function coreDownloadsDir(repo: string): string;
export function gitEnv(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export interface LegacyNativeDepsMigration { moved: string[]; relinked: string[]; conflicts: string[]; failed: boolean }
export function migrateLegacyNativeDeps(repo: string, options?: { log?: (line: string) => void; warn?: (line: string) => void }): LegacyNativeDepsMigration;
