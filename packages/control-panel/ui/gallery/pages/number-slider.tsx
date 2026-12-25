import { Field, NumberSlider } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A number box and a slider that move together.',
  usedIn: 'Mouse, Hands',
  variants: [
    { label: 'Default', node: <Field as="div" label="Number slider"><NumberSlider label="Number slider" name="sample-number-slider" min={0} max={100} step={1} defaultValue={40} /></Field> },
    { label: 'With unit', node: <Field as="div" label="Volume"><NumberSlider label="Volume" name="sample-number-slider-unit" min={0} max={100} step={1} defaultValue={40} unit="%" /></Field> },
    { label: 'Disabled', node: <Field as="div" label="Locked"><NumberSlider label="Locked" name="sample-number-slider-disabled" min={0} max={100} step={1} defaultValue={40} disabled /></Field> },
  ],
  usage: {
    import: "import { NumberSlider } from '/design-system/components/index.ts';",
    code: '<NumberSlider label="Volume" name="volume" min={0} max={100} step={1} defaultValue={40} unit="%" />',
    live: <NumberSlider label="Master volume" name="usage-volume" min={0} max={100} step={1} defaultValue={60} unit="%" />,
  },
});
