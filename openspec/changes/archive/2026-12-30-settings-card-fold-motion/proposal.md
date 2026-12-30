## Why

Switching tabs eases a card to its new height, but folding or unfolding the Runtime or App card with its chevron makes the card jump to its new height while only the column around it eases. The control-panel spec also still places a Fullscreen toggle beside Embedded on Build, while Build takes Fullscreen from General. And while a dropdown saves its choice, such as Build's Embedded or Published pill, its spinner joins the chevron and the pill grows wider, then shrinks back when the save ends.

## What Changes

- Folding or unfolding the Runtime or App card eases that card itself with the shared tab height transition, so the cards below follow its edge, and reduced motion lands at once.
- The Build Fullscreen requirement describes what Build shows: Fullscreen in General, the same saved Run value Run and Publish show, and no toggle of its own beside the package mode.
- While a dropdown saves its choice, the spinner takes the chevron's place in the same spot, so the dropdown keeps its width; the chevron comes back when the save ends.

## Capabilities

### Modified Capabilities

- `control-panel`: The shared tab-block motion covers the Runtime and App card folds, Build's Fullscreen requirement names General instead of a toggle beside Embedded, and a saving dropdown keeps its width.

## Impact

The settings cards' fold call passes its own card to the existing height transition, and the shared dropdown's busy style moves its spinner into the chevron's place instead of widening the button. Saved folds, tab order, tab switches, the Run, Build and Publish switch and package builds do not change.
