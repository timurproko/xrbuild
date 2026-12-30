## Why

Switching tabs eases a card to its new height, but folding or unfolding the Runtime or App card with its chevron makes the card jump to its new height while only the column around it eases. The control-panel spec also still places a Fullscreen toggle beside Embedded on Build, while Build takes Fullscreen from General.

## What Changes

- Folding or unfolding the Runtime or App card eases that card itself with the shared tab height transition, so the cards below follow its edge, and reduced motion lands at once.
- The Build Fullscreen requirement describes what Build shows: Fullscreen in General, the same saved Run value Run and Publish show, and no toggle of its own beside the package mode.

## Capabilities

### Modified Capabilities

- `control-panel`: The shared tab-block motion covers the Runtime and App card folds, and Build's Fullscreen requirement names General instead of a toggle beside Embedded.

## Impact

The settings cards' fold call passes its own card to the existing height transition. Saved folds, tab order, tab switches, the Run, Build and Publish switch and package builds do not change.
