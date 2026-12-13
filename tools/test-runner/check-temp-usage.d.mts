export const REVIEWED: ReadonlyArray<{ file: string; api: string; count: number; reason: string; bridge?: boolean }>;
export const REVIEWED_NATIVE: ReadonlyArray<{ file: string; api: string; count: number; reason: string }>;
export function findTempUses(text: string, file?: string): Array<{ api: string; line: number }>;
export function checkTempUsage(options?: { root?: string; files?: string[]; native?: string[] }): string[];
