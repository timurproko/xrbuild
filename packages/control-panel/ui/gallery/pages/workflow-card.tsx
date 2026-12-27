import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 300) => ({ src: `/gallery/fixtures/workflow-card.html?state=${state}`, height });

export default definePage({
  description: 'The app card with its Run, Build and Publish tabs, platform choice and action button.',
  usedIn: 'Apps',
  variants: [
    { label: 'Run', wide: true, frame: frame('run', 172) },
    { label: 'Headset Run — connected and ready', wide: true, frame: frame('run-headset', 172) },
    { label: 'Headset Run — disconnected (Cable)', wide: true, frame: frame('run-headset-cable', 172) },
    { label: 'Headset Run — disconnected (WiFi)', wide: true, frame: frame('run-headset-wifi', 172) },
    { label: 'Headset Run — install Android tools', wide: true, frame: frame('run-headset-adb') },
    { label: 'Headset Run — Android tools not installable here', wide: true, frame: frame('run-headset-adb-unavailable') },
    { label: 'Headset Run — allow USB debugging', wide: true, frame: frame('run-headset-debugging') },
    { label: 'Headset Run — more than one Quest', wide: true, frame: frame('run-headset-multiple') },
    { label: 'Headset Run — install development runtime', wide: true, frame: frame('run-headset-runtime') },
    { label: 'Headset Run — first-time runtime terms', wide: true, frame: frame('run-headset-terms') },
    { label: 'Headset Run — another runtime version', wide: true, frame: frame('run-headset-version') },
    { label: 'Headset Run — checking runtime', wide: true, frame: frame('run-headset-checking') },
    { label: 'Headset Run — runtime check needs restart', wide: true, frame: frame('run-headset-away') },
    { label: 'Headset Run — installing', wide: true, frame: frame('run-headset-installing') },
    { label: 'Build', wide: true, frame: frame('build', 420) },
    { label: 'Build error', wide: true, frame: frame('build-error', 420) },
    { label: 'Publish', wide: true, frame: frame('publish', 380) },
    { label: 'Publish warning', wide: true, frame: frame('publish-warning', 380) },
    { label: 'Locked by run', wide: true, frame: frame('locked-run', 420) },
    { label: 'Preparing', wide: true, frame: frame('build-preparing', 420) },
    { label: 'Not published', wide: true, frame: frame('build-unpublished', 300) },
    { label: 'Manifest errors', wide: true, frame: frame('manifest-errors', 200) },
  ],
  usage: {
    import: "import { showWorkflowCard } from '/features/apps/workflow-card.tsx';",
    code: 'showWorkflowCard(host, model); // model: surface, tabs, platform, toggles, build, action, lock',
    live: <Text variant="help" as="p">The tiles above are drawn by this call with sample data.</Text>,
  },
});
