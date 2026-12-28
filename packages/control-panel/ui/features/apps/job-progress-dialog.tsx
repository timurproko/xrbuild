import { drawInto } from '../../design-system/components/draw.tsx';
import { ProgressDialog, type ProgressParts } from '../../design-system/composites/index.ts';

const PARTS: ProgressParts = {
  status: { id: 'job-progress-status-icon' }, title: { id: 'job-progress-title' }, message: { id: 'job-progress-message' }, close: { id: 'job-progress-x' },
  copy: { id: 'job-progress-copy' }, output: { id: 'job-progress-output' }, actions: { id: 'job-progress-actions' }, autoclose: { id: 'job-progress-autoclose' },
  cancel: { id: 'job-progress-cancel' }, retry: { id: 'job-progress-retry' }, restart: { id: 'job-progress-restart' }, dismiss: { id: 'job-progress-close' },
};

export function mountJobProgressDialog(dialog: HTMLElement) {
  return drawInto(dialog, <ProgressDialog parts={PARTS} title="Building" message="Starting build…" output="Waiting for output…" storage={localStorage} />);
}
