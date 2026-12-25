import { Field, Slider } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A draggable range, filled up to its value or plain.',
  usedIn: 'Hands, Mouse',
  variants: [
    { label: 'Filled', node: <Field label="Filled range"><Slider id="example-range" name="sample-range" min={0} max={100} step={1} defaultValue={40} /></Field> },
    { label: 'Plain', node: <Field label="Plain range"><Slider fill={false} id="example-range-plain" name="sample-range-plain" min={0} max={100} step={1} defaultValue={40} /></Field> },
    { label: 'Hue', node: <Field label="Color range"><Slider hue id="example-range-hue" name="sample-range-hue" min={0} max={359} step={1} defaultValue={180} /></Field> },
    { label: 'Disabled', node: <Field label="Disabled range"><Slider name="sample-range-disabled" min={0} max={100} step={1} defaultValue={40} disabled /></Field> },
  ],
  usage: {
    import: "import { Slider } from '/design-system/components/index.ts';",
    code: '<Slider name="opacity" min={0} max={100} step={1} defaultValue={40} />',
    live: <Slider name="usage-opacity" min={0} max={100} step={1} defaultValue={40} />,
  },
});
