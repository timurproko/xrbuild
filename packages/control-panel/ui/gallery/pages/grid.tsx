import { Badge, Grid } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'Children in equal columns, or as many columns as fit at a minimum width.',
  usedIn: 'Settings card, Render',
  variants: [
    { label: 'Auto', node: <Grid data-case-row="grid" style={{ width: '100%' }}><Badge tone="ok">One</Badge><Badge tone="warn">Two</Badge><Badge tone="run">Three</Badge><Badge tone="err">Four</Badge></Grid> },
    { label: 'Three columns', node: <Grid columns={3} data-case-row="grid-3" style={{ width: '100%' }}><Badge tone="ok">One</Badge><Badge tone="warn">Two</Badge><Badge tone="run">Three</Badge></Grid> },
    { label: 'Fill', node: <Grid columns="fill" minWidth={120} data-case-row="grid-fill" style={{ width: '100%' }}><Badge tone="ok">One</Badge><Badge tone="warn">Two</Badge><Badge tone="run">Three</Badge><Badge tone="err">Four</Badge><Badge tone="neutral">Five</Badge></Grid> },
  ],
  usage: {
    import: "import { Grid } from '/design-system/components/index.ts';",
    code: '<Grid columns={3}>…</Grid>\n<Grid columns="fill" minWidth={180}>…</Grid>',
  },
});
