import { DragHandle, Panel } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const surface = (label: string) => <Panel style={{ position: 'relative', width: '100%', minHeight: 'var(--ds-space-48)' }}><DragHandle label={label} /></Panel>;

export default definePage({
  description: 'The six-dot grip a floating surface moves by, centred on its top edge. Its owner moves the surface on a drag that starts on it and on its arrow keys.',
  usedIn: 'Debug widgets, the running test dialog',
  variants: [
    { label: 'On a surface', node: surface('Move the sample') },
  ],
  usage: {
    import: "import { DragHandle } from '/design-system/components/index.ts';",
    code: '<DragHandle label="Move the test dialog; use arrow keys" />',
    live: surface('Move the live sample'),
  },
});
