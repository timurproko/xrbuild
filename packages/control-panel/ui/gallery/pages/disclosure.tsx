import { Disclosure, Help } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const body = <Help as="p">Additional details are revealed here.</Help>;

export default definePage({
  description: 'A summary line that opens extra details under it.',
  usedIn: 'Plugin settings',
  variants: [
    { label: 'Closed', node: <Disclosure summary="Disclosure">{body}</Disclosure> },
    { label: 'Open', node: <Disclosure summary="Disclosure" open>{body}</Disclosure> },
  ],
  usage: {
    import: "import { Disclosure } from '/design-system/components/index.ts';",
    code: '<Disclosure summary="Advanced">\n  <Help as="p">Details</Help>\n</Disclosure>',
    live: <Disclosure summary="Advanced">{body}</Disclosure>,
  },
});
