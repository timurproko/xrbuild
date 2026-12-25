// The spinner is plain markup the panel's views repeat; the stylesheet draws it.
import { definePage } from '../library.ts';

const beside = <span className="row"><button type="button" className="action-button" aria-busy="true" disabled>Publish</button><span className="xrb-busy-after" role="status"><span className="xrb-spinner xrb-spinner-small" aria-hidden="true" /><span className="xrb-visually-hidden">Publishing…</span></span></span>;

export default definePage({
  description: 'A turning ring that shows work in progress.',
  usedIn: 'Dialogs, Saving, Workflow card',
  variants: [
    { label: 'Accent', plain: true, node: <span className="xrb-spinner xrb-spinner-accent" role="status" aria-label="Loading" /> },
    { label: 'Small', plain: true, node: <span className="xrb-spinner xrb-spinner-small" aria-hidden="true" /> },
    { label: 'Beside a button', plain: true, node: beside },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<span class="xrb-spinner xrb-spinner-small" aria-hidden="true"></span>',
    live: <span className="xrb-spinner xrb-spinner-small" aria-hidden="true" />,
  },
});
