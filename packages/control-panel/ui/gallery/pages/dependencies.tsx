import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 560) => ({ src: `/gallery/fixtures/install-dependencies.html?state=${state}`, height });

export default definePage({
  description: 'The checklist that installs the desktop build tools and libraries before a Rebuild.',
  usedIn: 'Desktop setup',
  variants: [
    { label: 'Missing', wide: true, frame: frame('missing') },
    { label: 'Partial', wide: true, frame: frame('partial') },
    { label: 'Installing', wide: true, frame: frame('installing') },
    { label: 'Elsewhere', wide: true, frame: frame('libraries-ready') },
    { label: 'Ready', wide: true, frame: frame('ready') },
    { label: 'Done', wide: true, frame: frame('complete') },
    { label: 'Failed', wide: true, frame: frame('failed') },
    { label: 'Restart', wide: true, frame: frame('restart') },
    { label: 'Blocked', wide: true, frame: frame('blocked') },
    { label: 'Offline', wide: true, frame: frame('connection') },
  ],
  usage: {
    import: "import { desktopSetupBeforeRebuild } from '/features/console/desktop-setup.js';",
    code: 'await desktopSetupBeforeRebuild({ origin }); // draws <Dependencies rows={desktopChecklistRows(status)} />',
    live: <Text variant="help" as="p">The tiles run the setup with simulated installs; nothing is installed.</Text>,
  },
});
