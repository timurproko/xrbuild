import { Disclosure, Help } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const body = <Help as="p">Additional details are revealed here.</Help>;

export default definePage({
  description: 'The one small opener: a capitalised word after a chevron that opens extra details under it (Output, Report, Details, Advanced).',
  usedIn: 'Jobs, Debug Tests results, Update review, Plugin settings',
  variants: [
    { label: 'Closed', node: <Disclosure summary="Output">{body}</Disclosure> },
    { label: 'Open', node: <Disclosure summary="Report" open>{body}</Disclosure> },
  ],
  usage: {
    import: "import { Disclosure } from '/design-system/components/index.ts';",
    code: '<Disclosure summary="Advanced">\n  <Help as="p">Details</Help>\n</Disclosure>',
    live: <Disclosure summary="Advanced">{body}</Disclosure>,
  },
});
