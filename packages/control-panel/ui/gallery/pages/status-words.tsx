import { Badge } from '/design-system/components/index.ts';
import { STATUS_LISTS } from '/design-system/status-words.ts';
import { definePage } from '../library.ts';

// One variant per list: each state's word in its tone, drawn from the list the panel reads, so this page cannot drift from it.
export default definePage({
  description: 'The one word and tone of each state. A word starts with a capital and the rest stays lowercase; the state id stays as the server spells it.',
  usedIn: 'Jobs, Debug Tests, Debug widgets',
  variants: Object.entries(STATUS_LISTS).map(([label, list]) => ({
    label, wide: true,
    node: <div className="ds-button-row" data-status-list={label}>{Object.entries(list).map(([id, { word, tone }]) => <Badge key={id} tone={tone}>{word}</Badge>)}</div>,
  })),
  usage: {
    import: "import { JOB_STATUS } from '/design-system/status-words.ts';",
    code: '<Badge tone={JOB_STATUS[state].tone}>{JOB_STATUS[state].word}</Badge>',
    live: <Badge tone="run">Running</Badge>,
  },
});
