import type { JobProgressAction, RebuildJob } from './rebuild-dialog.ts';
export function desktopSetupBeforeRebuild(origin: string, options?: {
  progress?: JobProgressAction; onJob?: (job: RebuildJob) => void; onChecklistConfirmed?: () => void; document?: Document; action?: string;
}): Promise<boolean>;
