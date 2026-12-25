import { definePage } from '../library.ts';

const frame = (state: string, height = 260) => ({ src: `/gallery/fixtures/publisher.html?state=${state}`, height });

export default definePage({
  description: "A publisher's sign-in row in Settings and the result notices on the Publish tab.",
  usedIn: 'Settings, Publish tab',
  variants: [
    { label: 'Signed out', frame: frame('signed-out') },
    { label: 'Signing in', frame: frame('signing-in') },
    { label: 'Signed in', frame: frame('signed-in') },
    { label: 'Unavailable', frame: frame('unavailable') },
    { label: 'Missing', frame: frame('prerequisite', 300) },
    { label: 'Blocked', frame: frame('blocked', 300) },
    { label: 'Not set up', frame: frame('result-warning', 220) },
    { label: 'Failed', frame: frame('result-error', 260) },
    { label: 'Marks', frame: frame('dropdown', 320) },
  ],
  usage: {
    import: "import { PublisherAccess } from '/features/plugins/publisher-access.tsx';",
    code: '<PublisherAccess status={status} busy={null} />',
    live: <p className="xrb-help">Each tile draws a publisher status with sample data; nothing is sent.</p>,
  },
});
