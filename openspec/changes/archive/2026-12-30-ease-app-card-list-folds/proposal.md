## Why

Folding or unfolding the Runtime or App card eases that card with the shared tab height transition, but the chevrons of the Builds list on Build and the Live list on Publish still ease only the project column around the app card, so the card jumps inside it while the column eases. The control-panel spec also still calls Build's package mode a toggle, while Build shows it as a dropdown.

## What Changes

- Folding or unfolding the Builds or Live list eases the app card itself with the shared 220ms tab height transition, so the Runtime card below follows its edge, and reduced motion lands at once.
- The Build Embedded alignment requirement names the package mode dropdown (Embedded or Published) instead of a toggle.

## Capabilities

### Modified Capabilities

- `control-panel`: The shared tab-block motion covers the Builds and Live list folds on the app card, and Build's package mode alignment requirement names the dropdown.

## Impact

The Builds and Live chevrons pass the app card to the existing height transition, which then eases that card instead of the project column. The platform switch and the Run, Build and Publish tab switch keep easing the column. Saved folds, the lists' rows and their animations do not change.
