export function coreNativeDepsDir(repo: string): string;
export function coreDownloadsDir(repo: string): string;
export interface LegacyNativeDepsMigration { moved: string[]; relinked: string[]; conflicts: string[] }
export function migrateLegacyNativeDeps(repo: string, options?: { log?: (line: string) => void; warn?: (line: string) => void }): LegacyNativeDepsMigration;
