import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 900) => ({ src: `/gallery/fixtures/controller-map.html?state=${state}`, height });

export default definePage({
  description: "A headset app's Controllers section in its Display card: Left and Right tabs, then one binding field per input beside that controller's drawing.",
  usedIn: 'Apps, Run, Display card of a headset app',
  variants: [
    { label: 'Left', wide: true, frame: frame('left') },
    { label: 'Right', wide: true, frame: frame('right') },
    { label: 'Running', wide: true, frame: frame('running') },
    { label: 'Warnings', wide: true, frame: frame('warnings') },
  ],
  usage: {
    import: "import { mountControllerIsland } from '/features/hands/controller-mapping.js';",
    code: "// The Settings card's Controllers section (features/settings/sections/controllers.tsx) calls\n// model.actions.mountControllers(island, hand), which the panel answers with:\nreturn mountControllerIsland(island, app, { hands: [hand], heading: false, running, saved, edit, api, report });",
    live: <Text variant="help" as="p">Each tile is the app's own Settings card and controller island with a sample headset app. Choosing a binding changes only that tile.</Text>,
  },
});
