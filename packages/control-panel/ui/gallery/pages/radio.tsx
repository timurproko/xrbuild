import { Radio } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'One choice out of a short list.',
  usedIn: 'Setting fields',
  variants: [
    { label: 'Selected', node: <Radio name="sample-radio-a" value="a" label="First" defaultChecked /> },
    { label: 'Unselected', node: <Radio name="sample-radio-b" value="b" label="Second" /> },
    { label: 'Disabled', node: <Radio name="sample-radio-c" value="c" label="Disabled" disabled /> },
  ],
  usage: {
    import: "import { Radio } from '/design-system/components/index.ts';",
    code: '<Radio name="side" value="left" label="Left" defaultChecked />\n<Radio name="side" value="right" label="Right" />',
    live: <><Radio name="usage-side" value="left" label="Left" defaultChecked /><Radio name="usage-side" value="right" label="Right" /></>,
  },
});
