// The alert is plain markup the panel's views repeat; the stylesheet draws it.
import { definePage } from '../library.ts';

export default definePage({
  description: 'A boxed line that warns about or reports a problem.',
  usedIn: 'Run warning, Calibration',
  variants: [
    { label: 'Warning', plain: true, node: <div className="warning">Warning message.</div> },
    { label: 'Error', plain: true, node: <div className="xrb-error-banner">Error banner.</div> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<div class="xrb-error-banner">Error banner.</div>',
    live: <div className="xrb-error-banner">Could not save.</div>,
  },
});
