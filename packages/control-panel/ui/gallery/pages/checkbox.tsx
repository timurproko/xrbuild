import { Checkbox } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A box that is ticked or not.',
  usedIn: 'Widget items, Settings',
  variants: [
    { label: 'Checked', node: <Checkbox name="sample-check" label="Checked" defaultChecked /> },
    { label: 'Unchecked', node: <Checkbox name="sample-check-off" label="Unchecked" /> },
    { label: 'Disabled', node: <Checkbox name="sample-check-disabled" label="Disabled" disabled defaultChecked /> },
  ],
  usage: {
    import: "import { Checkbox } from '/design-system/components/index.ts';",
    code: '<Checkbox name="embed" label="Embedded" defaultChecked />',
    live: <Checkbox name="usage-embed" label="Embedded" defaultChecked />,
  },
});
