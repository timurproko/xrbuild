import { Glyph } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'An emoji symbol tinted to the theme.',
  usedIn: 'Apps, Plugins, Hands',
  variants: [
    { label: 'Plain', node: <Glyph symbol="🧩" /> },
    { label: 'Detailed', node: <Glyph symbol="🎛️" detailed /> },
  ],
  usage: {
    import: "import { Glyph } from '/design-system/components/index.ts';",
    code: '<Glyph symbol="🧩" detailed />',
  },
});
