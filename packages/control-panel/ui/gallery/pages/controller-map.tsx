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
    import: "import { controllerMapHtml, mountControllerMap } from '/features/hands/controller-map.js';",
    code: "root.innerHTML = controllerMapHtml({ bindings, actions, readOnly });\nmountControllerMap(root, { onChange });",
    live: <p className="xrb-help">A script draws this map today; each tile shows its output.</p>,
  },
});
