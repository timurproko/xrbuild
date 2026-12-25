import { IconButton } from '/design-system/components/index.ts';
import { DialogClose, DialogCornerActions, ProgressDialog, ProgressStatus } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const open = { open: true, style: { position: 'static', margin: 0 } } as const;
const parts = { status: { 'data-xrb-rebuild-status': '' }, title: { 'data-xrb-rebuild-title': '' }, message: { 'data-xrb-rebuild-message': '' }, close: { 'data-xrb-rebuild-x': '' }, output: { 'data-xrb-rebuild-output': '' }, cancel: { 'data-xrb-rebuild-cancel': '' }, retry: { 'data-xrb-rebuild-retry': '' }, restart: { 'data-xrb-rebuild-restart': '' }, dismiss: { 'data-xrb-rebuild-close': '' } };

const job = (label: string, props: Partial<Parameters<typeof ProgressDialog>[0]>) => (
  <dialog {...open} className="xrb-dialog xrb-progress-dialog xrb-rebuild-dialog" aria-label={label}>
    <ProgressDialog parts={parts} title="" message="" output="" {...props} />
  </dialog>
);

const running = job('Running', { state: 'running', title: 'Rebuilding', message: 'Build app-host…', output: 'Waiting for build output…' });

// The status header alone, as the setup checklists start: an icon, the title and message, then Refresh beside Close.
const status = <dialog {...open} className="xrb-dialog xrb-progress-dialog" aria-label="Status header">
  <ProgressStatus as="header" className="xrb-setup-dialog-header" icon="settings" title="Desktop setup" message="Install missing prerequisites, then rebuild the desktop host.">
    <DialogCornerActions>
      <IconButton icon="refresh" className="xrb-dialog-close" label="Refresh" tooltip="Refresh" />
      <DialogClose corner={false} attributes={{ 'data-tooltip': 'Close' }} />
    </DialogCornerActions>
  </ProgressStatus>
</dialog>;

export default definePage({
  description: 'A dialog that follows a job: its status, its output and the actions that fit its state.',
  usedIn: 'Rebuild, Update, Jobs',
  variants: [
    { label: 'Running', plain: true, node: running },
    { label: 'Done', plain: true, node: job('Done', { state: 'done', title: 'Rebuilt', message: 'Build finished.', output: 'ready' }) },
    { label: 'Failed', plain: true, node: job('Failed', { state: 'failed', title: 'Rebuild failed', message: 'Compile failed', output: 'error: compile failed', retry: true }) },
    { label: 'Restart', plain: true, node: job('Restart', { state: 'done', title: 'Updated, restart needed', message: 'Core c2b3e6d → 634d5c1.', output: 'step rebuild', restart: true }) },
    { label: 'Status header', plain: true, node: status },
  ],
  usage: {
    import: "import { DialogClose, DialogCornerActions, ProgressDialog, ProgressStatus } from '/design-system/composites/index.ts';",
    code: '<ProgressDialog parts={parts} state="running" title="Rebuilding" message="Build app-host…" output="" />',
    live: running,
  },
});
