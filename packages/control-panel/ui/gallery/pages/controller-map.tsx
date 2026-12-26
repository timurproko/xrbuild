import { ControllerMap } from '/features/hands/controller-map.tsx';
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
    import: "import { ControllerMap } from '/features/hands/controller-map.tsx';",
    code: '<ControllerMap bindings={bindings} actions={actions} readOnly={readOnly} onChange={onChange} />',
    live: <ControllerMap bindings={{ left: {}, right: {} }} hand="left" showHeading={false} />,
  },
});
