## Why

Some Debug widgets carry items a person does not want: the Machine card's bottom history graph, or the FPS card's Page rate limit and Hand drops rows. Hiding them meant living with them, because a widget showed every item it had. The Widgets list also changed while an app ran: rows moved to other groups, an app group appeared and rows grew explanation lines, so the list a person arranged from looked different from the one they knew. And at a common laptop width the board stacked its cards in one column although two fit.

## What Changes

- Each row in the Debug page's Widgets list shows a gear at its right on hover or focus. It opens a dialog with a checkbox for each item of that widget's card; unticking an item leaves it out of the widget's cards.
- Item choices are saved per preset (template) with the other board edits: they go into the board's values and Save preset stores them. Duplicating keeps them. Every item is shown by default, also in presets saved before.
- Apps honor the choices: the app page and console Debug cards, the in-app overlay and packages leave the same items out.
- While an app runs, the Widgets list keeps the groups and rows it shows while stopped, without explanation lines. Its rows are disabled and show no drag grip.
- The shared widget grid fits two cards side by side once each can be 260 px wide (was 300 px), so the board shows two columns wherever the Debug sidebar sits beside it at its default width.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: per-preset item choices for widgets, a Widgets list that does not change while an app runs, and a narrower minimum grid column.

## Impact

`embedded/plugins/debug` (presets, cards, board, styles and the app-facing preset resolution), the Debug page and its new dialog in `packages/control-panel/ui`, the console Debug tab, the runtime's overlay widget check in `packages/runtime`, `docs/debug.md` and the SDK README. App-declared topics are no longer offered in Widgets while their app runs; a preset that already holds one keeps it. An app built with an older runtime refuses a live overlay change whose cards carry item choices until it is rebuilt; its launch overlay already honors them.
