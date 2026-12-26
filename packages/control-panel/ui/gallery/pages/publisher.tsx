import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const settings = (state: string, height: number) => ({ src: `/gallery/fixtures/publisher.html?state=${state}`, height });
const publish = (state: string, height: number) => ({ src: `/gallery/fixtures/workflow-card.html?state=${state}`, height });

export default definePage({
  description: "The Azure publisher's account or setup row in its Settings card, and the Publish tab when a publisher is not set up or not served.",
  usedIn: 'Settings, Publish tab',
  variants: [
    { label: 'Signed out', wide: true, frame: settings('signed-out', 296) },
    { label: 'Signing in', wide: true, frame: settings('signing-in', 296) },
    { label: 'Signed in', wide: true, frame: settings('signed-in', 312) },
    { label: 'Unavailable', wide: true, frame: settings('unavailable', 312) },
    { label: 'Missing', wide: true, frame: settings('prerequisite', 282) },
    { label: 'Blocked', wide: true, frame: settings('blocked', 282) },
    { label: 'Not set up', wide: true, frame: publish('publish-not-configured', 342) },
    { label: 'Not served', wide: true, frame: publish('publish-not-served', 500) },
    { label: 'Marks', wide: true, frame: publish('publish-marks', 342) },
  ],
  usage: {
    import: "import { PublisherAccess } from '/features/plugins/publisher-access.tsx';",
    code: '<PublisherAccess status={status} busy={null} />',
    live: <Text variant="help" as="p">The Settings tiles draw the Settings page with the Azure plugin's own fields; the Publish tiles draw the app card. Nothing is sent.</Text>,
  },
});
