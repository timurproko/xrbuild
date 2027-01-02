## Why

The Update review can show a scrollbar beside its header even though the changes already scroll. The requested fix is to keep only the list scrolling, including while reading Details.

## What changes

- Keep the Update title, Close and Update in view while the list and expanded descriptions scroll together.
- Let shared progress logs shrink in short windows instead of making their dialogs scroll too.
- Keep only Photo, Video and Hands in the header capture menu, with slightly larger leading icons and no unavailable reasons.

## Capabilities

### Modified Capabilities

- `control-panel`: Update review and maintenance progress scrolling, and the header capture menu.

## Requested settings revision

The maintainer requested that the same pull request restrict compact control hit targets and align the VR Display card's Environment divider and bottom spacing with the other settings. The request approves these outcomes without a new design choice.

The maintainer also requested shared alignment for compact controls under field labels, matching the Fullscreen and Camera layout and preserving the compact standalone Environment swatch.

## Final panel refinements

Keep the run transport’s dividers neutral during video capture, put the Debug Test resize grip on the same corner as the Session card grip, keep New project spaced consistently when drawers open and close, and use modal controls and a platform badge in recording previews. These changes cover `control-panel`, `debug-module` and `hand-recorder`.
