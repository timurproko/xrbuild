import type { RebuildJob } from './rebuild-dialog.js';
export function heldJobForReview(origin: string, review: { files: string[] }, doc?: Document): Promise<RebuildJob | null>;
export function showHeldNotice(job: RebuildJob | null, doc: Document, origin: string): void;
export function dismissHeldNotice(doc?: Document): void;
