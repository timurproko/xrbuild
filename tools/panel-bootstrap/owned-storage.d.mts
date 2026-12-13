export interface OwnedStorageError { path: string; code: string; error: string }
export interface OwnedStorageEntry { name: string; identity: string; version: string; kind: 'file' | 'directory' | 'link'; bytes: number; link?: string }
export interface OwnedTreeInventory {
  path: string; bytes: number | null; files: number | null; size: 'complete' | 'partial' | 'unknown'; fingerprint: string | null;
  entries: OwnedStorageEntry[]; errors: OwnedStorageError[]; absent: boolean;
}
export function isOwnedPathContained(root: string, file: string, platform?: NodeJS.Platform): boolean;
export function assertContainedOwnedPath(root: string, name: string): Promise<string>;
export function measureOwnedTree(root: string, name: string, options?: { protectedNames?: string[] }): Promise<OwnedTreeInventory>;
export function removeOwnedTree(root: string, name: string, options?: {
  expectedFingerprint?: string; protectedNames?: string[]; retries?: number; signal?: AbortSignal;
}): Promise<{
  result: 'removed' | 'failed'; reason: string; removedBytes: number; removedFiles: number; errors: OwnedStorageError[]; inventory: OwnedTreeInventory;
}>;
