import { SetupHeader } from '/features/console/status-dialogs.tsx';
import { ProgressDialog, ProgressStatus } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const open = { open: true, style: { position: 'static', margin: 0 } } as const;
const parts = { status: { 'data-xrb-rebuild-status': '' }, title: { 'data-xrb-rebuild-title': '' }, message: { 'data-xrb-rebuild-message': '' }, close: { 'data-xrb-rebuild-x': '' }, output: { 'data-xrb-rebuild-output': '' }, cancel: { 'data-xrb-rebuild-cancel': '' }, retry: { 'data-xrb-rebuild-retry': '' }, restart: { 'data-xrb-rebuild-restart': '' }, dismiss: { 'data-xrb-rebuild-close': '' } };

const job = (label: string, props: Partial<Parameters<typeof ProgressDialog>[0]>) => (
  <dialog {...open} className="xrb-dialog xrb-progress-dialog xrb-rebuild-dialog" aria-label={label}>
    <ProgressDialog parts={parts} title="" message="" output="" {...props} />
  </dialog>
);

const running = job('Running', { state: 'running', title: 'Rebuilding', message: 'Build app-host…', output: 'Waiting for build output…' });

export default definePage({
  description: 'A dialog that follows a job: its status, its output and the actions that fit its state.',
  usedIn: 'Rebuild, Update, Jobs',
  variants: [
    { label: 'Running', plain: true, node: running },
    { label: 'Done', plain: true, node: job('Done', { state: 'done', title: 'Rebuilt', message: 'Build finished.', output: 'ready' }) },
    { label: 'Failed', plain: true, node: job('Failed', { state: 'failed', title: 'Rebuild failed', message: 'Compile failed', output: 'error: compile failed', retry: true }) },
    { label: 'Restart', plain: true, node: job('Restart', { state: 'done', title: 'Updated, restart needed', message: 'Core c2b3e6d → 634d5c1.', output: 'step rebuild', restart: true }) },
    { label: 'Setup header', plain: true, wide: true, node: <dialog {...open} className="xrb-dialog xrb-progress-dialog" aria-label="Setup header"><SetupHeader title="Set up the desktop build" titleId="design-setup-title" message="Install what is missing." messageId="design-setup-message" refresh={{ 'data-setup-refresh': '' }} close={{ 'data-setup-close': '' }} /></dialog> },
    { label: 'Session closed', plain: true, wide: true, node: <dialog {...open} className="xrb-dialog xrb-progress-dialog" aria-label="Session closed"><ProgressStatus icon="power" muted title="Session closed" message="http://127.0.0.1:5173" /></dialog> },
  ],
  usage: {
    import: "import { ProgressDialog } from '/design-system/composites/index.ts';",
    code: '<ProgressDialog parts={parts} state="running" title="Rebuilding" message="Build app-host…" output="" />',
    live: running,
  },
});
