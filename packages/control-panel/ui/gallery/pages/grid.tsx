import { Badge, Grid } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'Children in equal columns.',
  usedIn: 'Settings card, Render',
  variants: [
    { label: 'Auto', node: <Grid data-case-row="grid" style={{ width: '100%' }}><Badge tone="ok">one</Badge><Badge tone="warn">two</Badge><Badge tone="run">three</Badge><Badge tone="err">four</Badge></Grid> },
    { label: 'Three columns', node: <Grid columns={3} data-case-row="grid-3" style={{ width: '100%' }}><Badge tone="ok">one</Badge><Badge tone="warn">two</Badge><Badge tone="run">three</Badge></Grid> },
  ],
  usage: {
    import: "import { Grid } from '/design-system/components/index.ts';",
    code: '<Grid columns={3}>…</Grid>',
  },
});
