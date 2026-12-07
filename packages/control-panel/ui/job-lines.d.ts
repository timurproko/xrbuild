export type PipelineStage = 'resolve' | 'stage' | 'verify' | 'target';
export interface JobProgress { phase: PipelineStage; activity: string; at: number; total: number | null }
export const MAX_JOB_LINES: number;
export function keptJobLine(text: unknown): boolean;
export function trimJobLines(lines: string[], max?: number): string[];
export const JOB_LINE_QUIET_MS: number;
export function appendJobLine(lines: string[], text: string, stage?: string | null, max?: number, now?: number, quietMs?: number): string[];
export function pipelineStage(text: unknown): PipelineStage | null;
export function stageProgress(stage: string | null | undefined): { at: number; total: number } | null;
export function lineProgress(text: unknown, stage?: string | null): JobProgress | null | undefined;
export function progressText(job: { stage?: string | null; progress?: JobProgress | null } | null | undefined): string | null;
