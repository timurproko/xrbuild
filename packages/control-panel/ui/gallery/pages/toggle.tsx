import { Toggle } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A pill with a checkbox for a yes or no that sits in a row of actions.',
  usedIn: 'Workflow card (Dev server, Embedded)',
  variants: [
    { label: 'On', node: <Toggle defaultChecked>Dev server</Toggle> },
    { label: 'Off', node: <Toggle>Dev server</Toggle> },
    { label: 'Compact', node: <Toggle compact defaultChecked>Embedded</Toggle> },
    { label: 'Busy', node: <Toggle compact busy defaultChecked>Dev server</Toggle> },
    { label: 'Disabled', node: <Toggle defaultChecked disabled>Dev server</Toggle> },
  ],
  usage: {
    import: "import { Toggle } from '/design-system/components/index.ts';",
    code: '<Toggle compact defaultChecked>Dev server</Toggle>',
    live: <Toggle compact defaultChecked>Dev server</Toggle>,
  },
});
