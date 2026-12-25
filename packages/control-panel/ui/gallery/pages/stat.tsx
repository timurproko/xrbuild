import { definePage } from '../library.ts';

export default definePage({
  description: 'A number with its unit, tinted by how healthy it is.',
  usedIn: 'Header rates, Hands, Debug',
  variants: [
    { label: 'FPS', plain: true, node: <div className="stats-dock"><span className="stat good">60 <small>fps</small></span></div> },
    { label: 'Milliseconds', plain: true, node: <div className="stats-dock"><span className="stat warn">12 <small>ms</small></span></div> },
    { label: 'Idle', plain: true, node: <div className="stats-dock"><span className="stat bad">2 <small>errors</small></span></div> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<span class="stat good">60 <small>fps</small></span>',
  },
});
