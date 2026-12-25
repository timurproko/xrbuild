import { definePage } from '../library.ts';

const body = <p className="xrb-supporting-text">Additional details are revealed here.</p>;

export default definePage({
  description: 'A summary line that opens extra details under it.',
  usedIn: 'Plugin settings',
  variants: [
    { label: 'Closed', plain: true, node: <details className="xrb-disclosure"><summary>Disclosure</summary>{body}</details> },
    { label: 'Open', plain: true, node: <details className="xrb-disclosure" open><summary>Disclosure</summary>{body}</details> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<details class="xrb-disclosure">\n  <summary>Advanced</summary>\n  <p class="xrb-supporting-text">Details</p>\n</details>',
  },
});
