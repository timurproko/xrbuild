import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string) => ({ src: `/gallery/fixtures/hands-panel.html?state=${state}`, height: 420 });

export default definePage({
  description: 'The Hands side panel: the hand source, its transform, how it is displayed and its layers, one tab each.',
  usedIn: 'Hands',
  variants: [
    { label: 'Setup', frame: frame('setup') },
    { label: 'Transform', frame: frame('geometry') },
    { label: 'Display', frame: frame('appearance') },
    { label: 'Layers', frame: frame('post') },
  ],
  usage: {
    import: "import { HandsPage } from '/features/hands/page.tsx';",
    code: 'updateHandsPage({ tab: \'geometry\', provider, animation }); // the panel follows the page model',
    live: <Text variant="help" as="p">Each tile draws the panel with sample values; nothing starts or saves.</Text>,
  },
});
