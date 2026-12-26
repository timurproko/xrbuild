import { Badge, Brand, Header, Spacer } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'The app bar along the top of a page.',
  usedIn: 'Every page',
  variants: [
    { label: 'App bar', wide: true, node: <Header data-case-row="header" style={{ position: 'static', width: '100%' }}><Brand /><Spacer /><Badge tone="ok">Ready</Badge></Header> },
    { label: 'Wrapping', wide: true, node: <Header wrap data-case-row="header-wrap" style={{ position: 'static', width: 360, maxWidth: "100%" }}><Brand /><Spacer /><Badge tone="ok">Ready</Badge><Badge tone="run">Running</Badge></Header> },
  ],
  usage: {
    import: "import { Brand, Header, Spacer } from '/design-system/components/index.ts';",
    code: '<Header wrap><Brand /><Spacer />…</Header>',
  },
});
