import { Badge, Header } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'The app bar along the top of a page.',
  usedIn: 'Every page',
  variants: [
    { label: 'App bar', wide: true, node: <Header data-case-row="header" style={{ position: 'static', width: '100%' }}><h1 className="xrb-brand">XR Build</h1><span className="spacer" /><Badge tone="ok">Ready</Badge></Header> },
    { label: 'Wrapping', wide: true, node: <Header wrap data-case-row="header-wrap" style={{ position: 'static', width: 360, maxWidth: "100%" }}><h1 className="xrb-brand">XR Build</h1><span className="spacer" /><Badge tone="ok">Ready</Badge><Badge tone="run">Running</Badge></Header> },
  ],
  usage: {
    import: "import { Header } from '/design-system/components/index.ts';",
    code: '<Header wrap><h1 className="xrb-brand">XR Build</h1></Header>',
  },
});
