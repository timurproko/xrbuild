import type { RebuildJob } from './rebuild-dialog.js';
export function heldJobForReview(origin: string, review: { files: string[] }, doc?: Document): Promise<RebuildJob | null>;
