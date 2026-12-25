import { ControllerMap } from '/features/hands/controller-map.tsx';
import { definePage } from '../library.ts';

const frame = (state: string, height = 700) => ({ src: `/gallery/fixtures/controller-map.html?state=${state}`, height });

export default definePage({
  description: "Both controllers with one binding field per slot, for an app's action schema.",
  usedIn: 'App, Controllers',
  variants: [
    { label: 'Your schema', wide: true, frame: frame('user') },
    { label: 'Built-in', wide: true, frame: frame('built-in') },
    { label: 'Warnings', wide: true, frame: frame('warnings') },
  ],
  usage: {
    import: "import { ControllerMap } from '/features/hands/controller-map.tsx';",
    code: '<ControllerMap bindings={bindings} actions={actions} readOnly={readOnly} onChange={onChange} />',
    live: <ControllerMap bindings={{ left: {}, right: {} }} hand="left" showHeading={false} />,
  },
});
