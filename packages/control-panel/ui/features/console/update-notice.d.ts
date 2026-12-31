import type { RebuildJob } from './rebuild-dialog.ts';
export function heldJobForReview(origin: string, review: { files: string[] }, doc?: Document): Promise<RebuildJob | null>;
export function showHeldNotice(job: RebuildJob | null, doc: Document, origin: string): void;
export function dismissHeldNotice(doc?: Document): void;
export function repoLabel(repo: { role: 'core' | 'workspace'; roles?: Array<'core' | 'workspace'> }): string;
export function heldRefusal(repo: { error?: string | null }): string | null;
export function updateDetails(result: RebuildJob['result'], error?: string): string[];
export function announceUpdateNotice(job: RebuildJob, options?: { doc?: Document; origin?: string | null }): void;
