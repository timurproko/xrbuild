## Why

The Hands page offered the same show and hide choice in several places: a tracker checkbox and a mesh checkbox at the
top of the Display tab, a row for every skeleton layer in the Display box, and group headings above them. Adding a layer
grew every list, and the layer cards used a bare switch and an X that really deletes the card.

## What Changes

- The Display tab's SKELETON heading carries a switch with On or Off, like the Pointer tab's Controller. The tracker
  checkbox and the rows beside it are gone. Off dims the skeleton options and makes them inert.
- The Display box has no group headings: Skeleton, then the added mesh layer by its short name.
- The header switch and the Skeleton checkbox are one setting (`skeleton` in the page's display store).
- Adding a layer adds no Display row. Each skeleton layer card has a Show: Input skeleton checkbox for the comparison
  the old rows gave; it is saved per browser, never in a preset, and never reaches apps.
- A layer card's switch shows On or Off, and its X is a bin icon.
- The Apps page's Hands dialog shares the same header switch and has no mesh row.

## Capabilities

### Modified Capabilities

- `hands-module`: Viewer display menu, Grouped Display box, Display rows carry their states, Compact collapsed Display box.

## Impact

`features/hands/display.tsx`, `adjustments.tsx`, `postprocessing.tsx`, `pages/hands.ts`,
`features/apps/detail/hand-adjust.js`. Presets and the drawing route are unchanged.
