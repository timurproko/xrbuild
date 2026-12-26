export type PipelineStage = 'resolve' | 'stage' | 'verify' | 'target';
export interface JobProgress { phase: PipelineStage; activity: string; at: number; total: number | null }
export function isMaintenanceAttempt(job: { kind?: string; title?: string }): boolean;
export const MAX_JOB_LINES: number;
export function keptJobLine(text: unknown): boolean;
export function trimJobLines(lines: string[], max?: number): string[];
export const JOB_LINE_QUIET_MS: number;
export function appendJobLine(lines: string[], text: string, stage?: string | null, max?: number, now?: number, quietMs?: number): string[];
export function pipelineStage(text: unknown): PipelineStage | null;
export function stageProgress(stage: string | null | undefined): { at: number; total: number } | null;
export function lineProgress(text: unknown, stage?: string | null): JobProgress | null | undefined;
export function progressText(job: { stage?: string | null; progress?: JobProgress | null } | null | undefined): string | null;
export function displayJobLine(text: unknown): string;
export function activityText(job: { stage?: string | null; lines?: readonly unknown[] } | null | undefined): string | null;
export function displayJobLines(lines?: readonly unknown[]): string[];
export function failureSummary(error: unknown, fallback?: string): string;
export function queuedJobText(job: { state?: string; waitingFor?: string } | null | undefined): string | null;
export function preparationStepText(job: { state?: string; lines?: string[] } | null | undefined): string | null;
