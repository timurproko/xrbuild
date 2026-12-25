import { Dialog } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const open = { open: true, style: { position: 'static', margin: 0 } } as const;
const script = (state: string) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height: 320 });

const shell = <dialog {...open} className="xrb-dialog ask-dialog" aria-label="Dialog">
  <Dialog title="A dialog" titleId="design-dialog-title" close={{ attributes: { id: 'design-dialog-close' } }}><p className="xrb-help">The header with its corner close button, then the body.</p></Dialog>
</dialog>;

const form = <dialog {...open} className="xrb-dialog ask-dialog" aria-label="Form dialog">
  <Dialog title="A form dialog" titleTag="h1" headerClassName="xrb-dialog-header-compact" close={{ type: 'submit', appIcon: true, attributes: { value: 'cancel' } }} form={{ method: 'dialog' }}>
    <p className="xrb-help">A method="dialog" form closes it from the close button.</p>
  </Dialog>
</dialog>;

export default definePage({
  description: 'A modal window that asks, tells or collects values.',
  usedIn: 'Ask, Adjust hands, Icon studio, Debug overlay',
  variants: [
    { label: 'Shell', plain: true, node: shell },
    { label: 'Form', plain: true, node: form },
    { label: 'Confirmation', frame: script('confirmation') },
    { label: 'Question', frame: script('question') },
    { label: 'Message', frame: script('message') },
    { label: 'Error', frame: script('error') },
  ],
  usage: {
    import: "import { Dialog } from '/design-system/composites/index.ts';",
    code: '<dialog className="xrb-dialog" open><Dialog title="Title" close={{}}><p>Body</p></Dialog></dialog>',
    live: <dialog {...open} className="xrb-dialog ask-dialog" aria-label="Usage"><Dialog title="Title"><p className="xrb-help">Body</p></Dialog></dialog>,
  },
});
