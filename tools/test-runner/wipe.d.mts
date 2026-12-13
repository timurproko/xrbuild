import type { OwnedStorageError } from '@xr-build/panel-bootstrap/owned-storage';
export const RUN_NAME: RegExp;
export interface ScratchRunOptions { user?: string; current?: string; mayRun?: (pid: number) => boolean }
export interface ScratchRun { name: string; path: string; marker: { token: string; pid: number; user: string; repo: string } }
export interface UntouchedRun { name: string; path: string; reason: string }
export function processMayRun(pid: number): boolean;
export function listScratchRuns(parent: string, options?: ScratchRunOptions): Promise<{ parent: string; absent: boolean; runs: ScratchRun[]; untouched: UntouchedRun[] }>;
export interface WipedRun extends ScratchRun { bytes: number | null; result: 'removed' | 'failed' | 'skipped'; reason: string; removedBytes: number; errors: OwnedStorageError[] }
export function wipeScratchRuns(parents: readonly string[], options?: ScratchRunOptions): Promise<{
  parents: Array<{ parent: string; absent: boolean; runs: WipedRun[]; untouched: UntouchedRun[] }>; removedBytes: number; failed: WipedRun[];
}>;
