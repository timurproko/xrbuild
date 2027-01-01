export const RUN_MARKER: string;
export const RUN_PURPOSE: string;
export const MAX_SCRATCH_PARENT: number;
export const FIXTURE_TAIL: number;
export const VISIBLE_PATH_LIMIT: number;
export const repository: string;
export type ScratchSource = 'explicit' | 'workflow' | 'fallback';
export function fallbackScratchParent(options?: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform }): string;
export function scratchParent(options?: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform }): { parent: string; source: ScratchSource };
export function assertScratchPathBudget(parent: string, options?: { tail?: number; limit?: number }): number;
export function validateScratchParent(selected: { parent: string; source: ScratchSource }, options?: { core?: string; tail?: number }): Promise<string>;
export function readRunMarker(run: string): Promise<{ purpose: string; version: 1; repo: string; user: string; pid: number; token: string; started: string; children?: number[]; keep?: boolean } | null>;
export function scratchEnvironment(run: string, token: string, env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export function keepRequested(env?: NodeJS.ProcessEnv, keep?: boolean): boolean;
export interface ScratchRun { run: string; token: string; parent?: string; source?: ScratchSource; env: NodeJS.ProcessEnv; nested: boolean; keep: boolean }
export function withScratchRun<T>(work: (run: ScratchRun) => T | Promise<T>, options?: { env?: NodeJS.ProcessEnv; keep?: boolean; core?: string; tail?: number; log?: (line: string) => void; sweep?: { now?: () => number } }): Promise<T>;
