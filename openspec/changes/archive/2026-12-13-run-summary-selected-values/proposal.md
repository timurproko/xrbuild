# Proposal

## Why

The Run preset summary beside the Preset dropdown should show what is selected, not what is not. It showed a "No input" chip when no input was selected, and a 3D display's chip kept its "(3D)" mode even with the 2D switch on, so the summary could read both 3D and 2D at once.

## What Changes

- An empty Input shows no summary chip; the Input selector still reads None and saved inputs are unchanged.
- A switch may declare `offLabel`, its chip while off. The Desktop and Browser 2D switch declares 3D, so the summary always names the active view mode, 2D or 3D.
- A display provider's chip names its screen without its default mode; the Display selector keeps the mode in its option labels.
- `emptyLabel` stays accepted in Run declarations for compatibility and is no longer shown or served; the built-in and Headset declarations drop it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: summary chips name only selected values, switches may declare an off label, and display provider chips leave out their default mode.

## Impact

Panel summary composition (`run-parameter-summary.js`, `run-model.js`), the Run declaration check and types, the built-in Desktop/Browser and bundled Headset declarations, their tests and developer docs. No storage migration, preset format, launch, packaging or selector change. A display name cached by an earlier version (with its mode) can show until the providers load once, after which the cache holds the new name.
