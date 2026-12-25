import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 420) => ({ src: `/gallery/fixtures/prerequisite-setup.html?state=${state}`, height });

export default definePage({
  description: 'The first-start card that installs a file the app needs, such as the hand mesh models.',
  usedIn: 'Packaged setup',
  variants: [
    { label: 'First start', wide: true, frame: frame('first-start') },
    { label: 'File chosen', wide: true, frame: frame('file-chosen') },
    { label: 'Installing', wide: true, frame: frame('installing') },
    { label: 'Done', wide: true, frame: frame('done') },
    { label: 'Failed', wide: true, frame: frame('failed') },
  ],
  usage: {
    import: "import { prerequisiteSetupFixture } from '/gallery/fixtures/prerequisite-setup-fixture.js';",
    code: 'prerequisiteSetupFixture // the sample title, details, file name and messages the card shows',
    live: <Text variant="help" as="p">A script outside the panel's views draws this card; each tile shows its output.</Text>,
  },
});
