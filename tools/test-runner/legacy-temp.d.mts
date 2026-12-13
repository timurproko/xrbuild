export const LEGACY_PREFIXES: readonly string[];
export const RECEIPT: string;
export function legacyPrefix(name: string): string | null;
export interface LegacyCandidate { name: string; path: string; prefix: string; bytes: number; files: number; identity: string }
export function legacyTempCandidates(tempRoot: string, options?: { now?: number; quietMs?: number }): Promise<{ root: string; candidates: LegacyCandidate[]; refused: Array<{ name: string; reason: string }> }>;
export function migrateLegacyTestTemps(options: { tempRoot: string; home: string; testsActive?: () => Promise<boolean>; now?: number; quietMs?: number }): Promise<{
  status: 'complete' | 'partial' | 'refused' | 'already-complete'; reason?: string; receipt: string; root?: string; completed?: string;
  candidates: LegacyCandidate[]; refused: Array<{ name: string; reason: string }>; removed: Array<LegacyCandidate & { removedBytes: number }>;
  failed: Array<LegacyCandidate & { reason: string; removedBytes?: number }>; removedBytes: number;
}>;
