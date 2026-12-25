import { IconButton } from '/design-system/components/index.ts';
import { Menu, MenuItem, Popover } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const items = (close?: () => void) => <><MenuItem onClick={close}>First</MenuItem><MenuItem onClick={close}>Second</MenuItem></>;

// The open menu floats over the page, so the Open tile draws its panel in place under the button.
const open = <div className="xrb-stack">
  <IconButton icon="more" label="More, open" aria-haspopup="menu" aria-expanded="true" data-no-tooltip="" />
  <Menu label="More, open" style={{ position: 'static' }}>{items()}</Menu>
</div>;

export default definePage({
  description: 'An icon button that opens a small menu below it.',
  usedIn: 'Hands tabs (More)',
  variants: [
    { label: 'Closed', node: <Popover icon="more" label="More">{items}</Popover> },
    { label: 'Open', node: open },
  ],
  usage: {
    import: "import { Popover, MenuItem } from '/design-system/composites/index.ts';",
    code: '<Popover icon="more" label="More">{close => <MenuItem onClick={close}>First</MenuItem>}</Popover>',
    live: <Popover icon="more" label="More actions">{items}</Popover>,
  },
});
