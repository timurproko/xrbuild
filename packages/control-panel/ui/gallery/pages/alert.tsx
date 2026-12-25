import { Alert } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A boxed line that warns about or reports a problem.',
  usedIn: 'Run warning, Calibration',
  variants: [
    { label: 'Warning', node: <Alert>Warning message.</Alert> },
    { label: 'Error', node: <Alert tone="error">Error banner.</Alert> },
  ],
  usage: {
    import: "import { Alert } from '/design-system/components/index.ts';",
    code: '<Alert tone="error">Could not save.</Alert>',
    live: <Alert tone="error">Could not save.</Alert>,
  },
});
