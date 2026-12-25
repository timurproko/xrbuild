import { Field, Slider } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A draggable range, filled up to its value or plain.',
  usedIn: 'Hands, Mouse',
  variants: [
    { label: 'Filled', node: <Field label="Filled range"><Slider id="example-range" name="sample-range" min={0} max={100} step={1} defaultValue={40} /></Field> },
    { label: 'Plain', plain: true, node: <label className="xrb-field-label">Plain range<input id="example-range-plain" type="range" min="0" max="100" defaultValue="40" /></label> },
    { label: 'Hue', plain: true, node: <label className="xrb-field-label">Color range<input id="example-range-hue" className="xrb-range xrb-hue" type="range" min="0" max="359" defaultValue="180" /></label> },
    { label: 'Disabled', node: <Field label="Disabled range"><Slider name="sample-range-disabled" min={0} max={100} step={1} defaultValue={40} disabled /></Field> },
  ],
  usage: {
    import: "import { Slider } from '/design-system/components/index.ts';",
    code: '<Slider name="opacity" min={0} max={100} step={1} defaultValue={40} />',
    live: <Slider name="usage-opacity" min={0} max={100} step={1} defaultValue={40} />,
  },
});
