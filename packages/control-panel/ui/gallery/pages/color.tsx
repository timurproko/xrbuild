import { ColorField, ColorSwatch, SelectField } from '/design-system/components/index.ts';
import { PropertyField } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A colour swatch that opens the shared colour picker. Without a label it follows the control that names what it colours.',
  usedIn: 'Plugin settings, Hands, Pointer and a library dropdown such as UI Kit\'s Theme (without a label)',
  variants: [
    { label: 'Default', node: <ColorField label="Colour" name="sample-color" value="#3366ff" /> },
    { label: 'Without a label', node: <SelectField label="Mode" name="sample-color-mode" value="hand" options={['hand', 'controller']} labels={{ hand: 'Hands', controller: 'Controllers' }}
      after={<ColorSwatch name="sample-color-alone" value="#ffffff" label="Choose ray color" />} /> },
    { label: 'In a setting', node: <PropertyField property={{ kind: 'color', label: 'Tint', name: 'sample-tint', value: '#3366ff' }} /> },
  ],
  usage: {
    import: "import { ColorField, ColorSwatch, SelectField } from '/design-system/components/index.ts';",
    code: '<ColorField label="Accent" name="accent" value="#3366ff" />',
    live: <ColorField label="Accent" name="usage-accent" value="#ff6633" />,
  },
});
