# Proposal

## Why

Joint axes draws the Constraints layer's joint frames, yet it sits in the viewer's Display card beside the skeletons it is not one of. With Smoothing and Constraints both on, Display lists only the last layer, so the first one cannot be seen. Both skeleton layers are drawn in the same yellow, and each card spends a whole row on a titled Color swatch.

## What Changes

- Joint axes moves to a Show row at the end of the Constraints card, like the Show row of the skeleton settings. It stays a preview-only drawing, enabled while Constraints is the last layer that is on.
- Display lists only skeletons and meshes: the provider's skeleton, then one row per enabled skeleton layer in run order. The first layer's row is new, off by default, and draws that layer's own output in the preview only.
- Each skeleton layer has its own colour: Smoothing orange, Constraints violet. The colour is a per-browser preference per layer, and the earlier shared yellow choice is no longer read.
- The colour swatch moves into the card header, just before the on/off switch, with no Color title.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: Display rows per skeleton layer, Joint axes in the Constraints card, per-layer colours and the header swatch.

## Impact

Viewer-only. Apps, recordings, presets and hand mesh plugins still receive only the final skeleton. A colour picked before this change for the shared corrected skeleton is not carried over.
