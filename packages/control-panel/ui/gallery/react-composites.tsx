// The panel's composites, one group per state: each draws what the dialogs, progress dialogs, setting fields, menus and
// the name editor draw in the panel itself.
import { createRoot } from 'react-dom/client';
import { enhanceSelects, installDropdowns, installIcons, installNumberSteppers, installRanges, installTooltips } from '/design-system/design-system.js';
import { SetupHeader } from '/features/console/status-dialogs.tsx';
import { Dialog, EmptyState, Menu, MenuItem, MenuLink, NameEditor, ProgressDialog, ProgressStatus, Popover, PropertyField, SearchField, type Property } from '/design-system/composites/index.ts';

const state = new URLSearchParams(location.search).get('state') ?? 'dialogs';
const open = { open: true, style: { position: 'static', margin: '0 0 16px' } } as const;
const parts = { status: { 'data-xrb-rebuild-status': '' }, title: { 'data-xrb-rebuild-title': '' }, message: { 'data-xrb-rebuild-message': '' }, close: { 'data-xrb-rebuild-x': '' }, output: { 'data-xrb-rebuild-output': '' }, cancel: { 'data-xrb-rebuild-cancel': '' }, retry: { 'data-xrb-rebuild-retry': '' }, restart: { 'data-xrb-rebuild-restart': '' }, dismiss: { 'data-xrb-rebuild-close': '' } };

function Dialogs() {
  return <div className="xrb-stack">
    <h2>Dialog shell</h2>
    <dialog {...open} className="xrb-dialog ask-dialog" aria-label="Dialog"><Dialog title="A dialog" titleId="gallery-dialog-title" close={{ attributes: { id: 'gallery-dialog-close' } }}><p className="xrb-help">The header with its corner close button, then the body.</p></Dialog></dialog>
    <dialog {...open} className="xrb-dialog ask-dialog" aria-label="Form dialog"><Dialog title="A form dialog" titleTag="h1" headerClassName="xrb-dialog-header-compact" close={{ type: 'submit', appIcon: true, attributes: { value: 'cancel' } }} form={{ method: 'dialog' }}><p className="xrb-help">A method="dialog" form closes it from the close button.</p></Dialog></dialog>
    <dialog {...open} className="xrb-dialog xrb-progress-dialog" aria-label="Setup header"><SetupHeader title="Set up the desktop build" titleId="gallery-setup-title" message="Install what is missing." messageId="gallery-setup-message" refresh={{ 'data-setup-refresh': '' }} close={{ 'data-setup-close': '' }} /></dialog>
    <dialog {...open} className="xrb-dialog xrb-progress-dialog" aria-label="Session closed"><ProgressStatus icon="power" muted title="Session closed" message="http://127.0.0.1:5173" /></dialog>
  </div>;
}

function Progress() {
  const dialog = (key: string, label: string, props: Partial<Parameters<typeof ProgressDialog>[0]>) => <div key={key} data-case-row={key}><h3>{label}</h3><dialog {...open} className="xrb-dialog xrb-progress-dialog xrb-rebuild-dialog" aria-label={label}><ProgressDialog parts={parts} title="" message="" output="" {...props} /></dialog></div>;
  return <div className="xrb-stack">
    <h2>Progress dialog</h2>
    {dialog('running', 'Running', { state: 'running', title: 'Rebuilding', message: 'Build app-host…', output: 'Waiting for build output…' })}
    {dialog('done', 'Done', { state: 'done', title: 'Rebuilt', message: 'Build finished.', output: 'ready' })}
    {dialog('failed', 'Failed with Retry', { state: 'failed', title: 'Rebuild failed', message: 'Compile failed', output: 'error: compile failed', retry: true })}
    {dialog('restart', 'Done with Restart', { state: 'done', title: 'Updated, restart needed', message: 'Core c2b3e6d → 634d5c1.', output: 'step rebuild', restart: true })}
  </div>;
}

const settings: Property[] = [
  { kind: 'boolean', label: 'Enabled', name: 'gallery-enabled', checked: true },
  { kind: 'boolean', label: 'Disabled', name: 'gallery-off', checked: false },
  { kind: 'boolean', label: 'Locked on', name: 'gallery-locked', checked: true, disabled: true, hint: 'Set by the app.' },
  { kind: 'select', select: { label: 'Quality', name: 'gallery-quality', value: 'high', options: ['low', 'high'], labels: { low: 'Low', high: 'High' } } },
  { kind: 'text', label: 'Name', name: 'gallery-name', value: 'Studio', hint: 'Shown in the list.' },
  { kind: 'text', label: 'Shortcut', name: 'gallery-shortcut', value: '', shortcut: true },
  { kind: 'number', label: 'Count', name: 'gallery-count', value: 3, min: 0, max: 10, step: 1 },
  { kind: 'range', label: 'Opacity', name: 'gallery-opacity', value: 40, min: 0, max: 100, step: 1, unit: '%' },
  { kind: 'color', label: 'Tint', name: 'gallery-tint', value: '#3366ff' },
  { kind: 'text', label: 'With an error', name: 'gallery-error', value: 'x', error: 'Use at least two characters.' },
];

function Properties({ surface }: { surface: 'react' | 'drawn' }) {
  return <div className="xrb-stack"><h2>{surface === 'react' ? 'Setting fields' : 'Setting fields on a drawn page'}</h2><div className="settings-grid">{settings.map(property => <PropertyField key={property.kind === 'select' ? property.select.name : property.name} property={property} surface={surface} />)}</div></div>;
}

function Menus() {
  return <div className="xrb-stack">
    <h2>Menus, popover and search</h2>
    <Menu label="Sample menu" className="xrb-choice-menu" style={{ position: 'static' }}>
      <MenuItem>Rename</MenuItem><MenuItem checked>Sorted by name</MenuItem><MenuItem checked={false}>Sorted by date</MenuItem><MenuLink href="#docs">Open docs</MenuLink><MenuItem tone="danger">Delete</MenuItem>
    </Menu>
    <div className="row"><Popover icon="more" label="More">{close => <><MenuItem onClick={close}>First</MenuItem><MenuItem onClick={close}>Second</MenuItem></>}</Popover></div>
    <div className="row xrb-search"><SearchField label="Search apps" value="" onSearch={() => {}} onClose={() => {}} /></div>
  </div>;
}

function Empty() {
  return <div className="xrb-stack"><h2>Empty states</h2><EmptyState>Nothing here yet.</EmptyState><EmptyState as="p" error>Could not load the list.</EmptyState></div>;
}

function Names() {
  const type = { fontSize: '14px', fontFamily: 'inherit', lineHeight: '20px', letterSpacing: 'normal', fontWeight: '400' };
  return <div className="xrb-stack"><h2>Name editor</h2><NameEditor value="Studio" label="App name" type={type} anchorLeft={0} alignText={false} onFinish={() => {}} /></div>;
}

try {
  const view = { dialogs: <Dialogs />, progress: <Progress />, fields: <Properties surface="react" />, drawn: <Properties surface="drawn" />, menus: <Menus />, empty: <Empty />, names: <Names /> }[state] ?? <Dialogs />;
  const root = document.querySelector('#composites-case')!;
  installIcons(document); enhanceSelects(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTooltips(document);
  // The drawn surface and the dialogs are pages design-system.js finishes after they are drawn (the dialogs' close icons come from its icon script), so they sit outside a React root.
  createRoot(root).render(state === 'drawn' || state === 'dialogs' ? <form>{view}</form> : <form data-react-root="">{view}</form>);
  new MutationObserver((_, observer) => { if (root.childElementCount) { observer.disconnect(); document.documentElement.dataset.fixtureReady = 'true'; } }).observe(root, { childList: true, subtree: true });
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
