import { useState } from 'react';
import { Dialog, DialogHeader, ErrorDialog } from '/design-system/composites/index.ts';
import { Badge, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const open = { open: true, style: { position: 'static', margin: 0 } } as const;

const shell = <dialog {...open} className="ds-dialog ask-dialog" aria-label="Dialog">
  <Dialog title="A dialog" titleId="design-dialog-title" close={{ attributes: { id: 'design-dialog-close' } }}><Text variant="help" as="p">The header with its corner close button, then the body.</Text></Dialog>
</dialog>;

const form = <dialog {...open} className="ds-dialog ask-dialog" aria-label="Form dialog">
  <Dialog title="A form dialog" titleTag="h1" headerClassName="ds-dialog-header-compact" close={{ type: 'submit', appIcon: true, attributes: { value: 'cancel' } }} form={{ method: 'dialog' }}>
    <Text variant="help" as="p">A method="dialog" form closes it from the close button.</Text>
  </Dialog>
</dialog>;

// A header of the dialog's own, as Adjust hands and Debug overlay draw it: the title with its controls, then the close.
const header = <dialog {...open} className="ds-dialog ask-dialog" aria-label="Header dialog">
  <DialogHeader close={{ appIcon: true }}><h3>Adjust hands</h3><Badge tone="ok">Tracking</Badge></DialogHeader>
  <Text variant="help" as="p">DialogHeader alone, where the title row carries more than the title.</Text>
</dialog>;

// The content the shared error dialog draws; each button reports itself under the dialog.
function ErrorExample() {
  const [pressed, setPressed] = useState('');
  const press = (name: string) => () => setPressed(`${name} pressed.`);
  return <>
    <dialog {...open} className="ds-dialog ds-error-dialog" aria-labelledby="design-error-title" aria-describedby="design-error-message">
      <ErrorDialog idPrefix="design-error" title="Build failed" message="The build stopped before it finished." details={'error: linker command failed with exit code 1'} retry onClose={press('Close')} onRetry={press('Retry')} onCopy={press('Copy')} />
    </dialog>
    <Text variant="help" as="p">{pressed || 'Each button reports here.'}</Text>
  </>;
}

export default definePage({
  description: 'The frame every modal shares: a header with its close button, then the body. Modals shows each dialog the app opens.',
  usedIn: 'Ask, Adjust hands, Icon studio, Debug overlay',
  variants: [
    { label: 'Shell', plain: true, node: shell },
    { label: 'Form', plain: true, node: form },
    { label: 'Own header', plain: true, node: header },
    { label: 'Error content', plain: true, node: <ErrorExample /> },
  ],
  usage: {
    import: "import { Dialog, DialogClose, DialogHeader, ErrorDialog } from '/design-system/composites/index.ts';",
    code: '// ErrorDialog is the content of the shared error dialog: <ErrorDialog idPrefix title message details retry />\n<dialog className="ds-dialog" open><Dialog title="Title" close={{}}><p>Body</p></Dialog></dialog>',
    live: <dialog {...open} className="ds-dialog ask-dialog" aria-label="Usage"><Dialog title="Title"><Text variant="help" as="p">Body</Text></Dialog></dialog>,
  },
});
