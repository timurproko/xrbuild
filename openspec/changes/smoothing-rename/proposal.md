# Proposal

## Why

The hands layer called Corrective skeleton mostly smooths and predicts the tracked pose. The name hides that, and a separate layer that constrains joint orientations is planned. People need the first layer to say what it does.

## What Changes

- Show the layer as Smoothing in the Add layer picker, its layer card, the Display row of the corrected skeleton and the Apps Hands dialog.
- Rename it in the hand correction documents and in the current specifications that name it.
- Keep the module id `core/experimental-refiner`, its settings and settings version 1, so saved presets and recordings load unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: The layer picker, layer card, colour choice and live settings name the layer Smoothing.
- `hand-postprocessing`: The first available correction module is named Smoothing.
- `hand-input`: The built-in module that replaced the capture-only refiner is named Smoothing.

## Impact

The module label, hand correction documents, current specifications and the tests that name the layer change. No identifier, stored value, setting, default or behaviour changes. Archived changes stay as written.
