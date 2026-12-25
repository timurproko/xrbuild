import { icons } from '/design-system/enhancers/icons.js';
import { Icon, IconButton, type XrbIconName } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const names = Object.keys(icons) as XrbIconName[];
const grid = (size: 'md' | 'sm') => (
  <div className="design-icon-grid">
    {names.map(name => <span key={name} className="design-icon-cell"><Icon name={name} size={size} /><code>{name}</code></span>)}
  </div>
);

export default definePage({
  description: 'The one icon set, drawn at two sizes and used inside buttons, tabs and menus.',
  usedIn: 'Every page',
  variants: [
    { label: 'All icons', wide: true, node: grid('md') },
    { label: 'Medium', node: <div className="row"><Icon name="settings" /><Icon name="eye" /><Icon name="hand" /></div> },
    { label: 'Small', node: <div className="row"><Icon name="settings" size="sm" /><Icon name="eye" size="sm" /><Icon name="hand" size="sm" /></div> },
  ],
  usage: {
    import: "import { Icon } from '/design-system/components/index.ts';",
    code: '<Icon name="settings" size="sm" />',
    live: <IconButton icon="settings" label="Settings" />,
  },
});
