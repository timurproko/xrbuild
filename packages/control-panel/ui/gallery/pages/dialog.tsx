import { useState } from 'react';
import { Dialog, DialogActions, ErrorDialog } from '/design-system/composites/index.ts';
import { Button, Field, Input, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const open = { open: true, className: 'ds-dialog ds-dialog-small', style: { position: 'static', margin: 0 } } as const;

function Sample({ mode }: { mode: 'form' | 'confirm' | 'danger' | 'busy' | 'long-title' }) {
  const form = mode === 'form' || mode === 'busy', busy = mode === 'busy';
  const label = form ? 'Save' : mode === 'danger' ? 'Delete' : 'Allow';
  return <dialog {...open} aria-label={`${mode} dialog`}>
    <Dialog title={form ? 'Save preset' : mode === 'danger' ? 'Delete preset?' : mode === 'long-title' ? 'Allow this app to continue with the selected provider?' : 'Allow permissions?'}
      description={form ? 'Give this preset a name.' : mode === 'danger' ? 'The saved preset will be removed.' : 'Allow the app to complete this step.'}
      form={{ onSubmit: event => event.preventDefault() }} close={{ attributes: { disabled: busy } }} busyAnnouncement={busy ? 'Saving' : undefined}
      actions={<DialogActions>
        <Button action disabled={busy}>Cancel</Button>
        <Button action type="submit" variant={mode === 'danger' ? 'default' : 'primary'} className={mode === 'danger' ? 'danger-solid' : undefined} disabled={busy} aria-busy={busy || undefined}>{label}</Button>
      </DialogActions>}>
      {form ? <Field label="Name"><Input name="name" defaultValue="Studio" disabled={busy} /></Field> : null}
    </Dialog>
  </dialog>;
}

function ErrorExample() {
  const [pressed, setPressed] = useState('');
  const press = (name: string) => () => setPressed(`${name} pressed.`);
  return <>
    <dialog {...open} aria-labelledby="design-error-title" aria-describedby="design-error-message">
      <ErrorDialog idPrefix="design-error" title="Build failed" message="The build stopped before it finished." details={'error: linker command failed with exit code 1'} retry onClose={press('Close')} onRetry={press('Retry')} onCopy={press('Copy')} />
    </dialog>
    <Text variant="help" as="p">{pressed || 'Each button reports here.'}</Text>
  </>;
}

export default definePage({
  description: 'One small dialog frame: title and close button, description, body and optional error, then the right-aligned actions. Primary goes last.',
  usedIn: 'Save preset, Add/Replace key, app questions, plugin confirmations, error dialogs',
  variants: [
    { label: 'Form', plain: true, node: <Sample mode="form" /> },
    { label: 'Confirm', plain: true, node: <Sample mode="confirm" /> },
    { label: 'Wrapping title', plain: true, node: <Sample mode="long-title" /> },
    { label: 'Relay permissions', wide: true, frame: { src:'/gallery/fixtures/dialogs.html?state=relay-permissions', height:340 } },
    { label: 'Danger', plain: true, node: <Sample mode="danger" /> },
    { label: 'Error content', plain: true, node: <ErrorExample /> },
    { label: 'Busy (same width)', plain: true, node: <Sample mode="busy" /> },
  ],
  usage: {
    import: "import { Dialog, DialogActions, DialogDescription, DialogError, DialogHeader, ErrorDialog } from '/design-system/composites/index.ts';",
    code: `<dialog className="ds-dialog ds-dialog-small"><Dialog title="Title" description="Description" actions={<DialogActions>…</DialogActions>}>…</Dialog></dialog>

<ErrorDialog idPrefix="build-error" title="Build failed" message="Try again." retry onRetry={retryBuild} />

// The same frame pieces can be used separately for larger tools.
<DialogHeader><h3>Title</h3></DialogHeader>
<DialogDescription>Description</DialogDescription>
<DialogError>Could not save.</DialogError>`,
    live: <Sample mode="confirm" />,
  },
});
