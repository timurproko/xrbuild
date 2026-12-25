import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string) => ({ src: `/gallery/fixtures/run-dock.html?state=${state}`, height: 72 });

export default definePage({
  description: "Start, Pause and the run's state, pinned in the header so a run can be stopped from anywhere on the page.",
  usedIn: 'Apps header',
  variants: [
    { label: 'Idle', wide: true, frame: frame('idle') },
    { label: 'Running', wide: true, frame: frame('running') },
  ],
  usage: {
    import: "import { mountRunDock } from '/features/apps/run-dock.tsx';",
    code: 'const publish = mountRunDock(dock, { onRun, onPause });\npublish({ running, hidden: false, disabled: false, title, paused, pauseEnabled });',
    live: <Text variant="help" as="p">Each tile mounts the dock in its own header with a sample state.</Text>,
  },
});
