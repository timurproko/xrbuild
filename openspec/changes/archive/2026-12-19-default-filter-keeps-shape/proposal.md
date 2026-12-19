# Proposal

## Why

With no hands layer on, the default hand filter smoothed and predicted every joint coordinate on its own. Joints at different distances from the wrist then moved by different amounts, so on fast moves the skeleton changed shape from one frame to the next about twice as much as the tracked hand. Meshes drawn from that skeleton flicker and wobble.

## What Changes

- The default filter filters and predicts the palm as one rigid frame (origin and rotation) and each joint relative to that frame.
- Fingers are predicted at 0.6 strength, and the filter opens its cutoff with one whole-hand speed, so the palm and fingers trail by the same time.
- `HandInputOptions.rigid` (default true) turns this off to get the previous per-coordinate filter.
- Pinch and grab still read the raw keypoints, so their timing does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: The default filter keeps the skeleton's shape while the hand moves.

## Impact

Hands read through the default filter move slightly differently: the shape change per frame at wrist 0.25-0.4 m/s drops from 12.9 to 10.1 mm (p95, largest joint after a rigid fit; the tracked hand gives 8.7 mm), the displayed wrist lags 0.8 mm less and the index tip 0.2 mm more. Layers that own smoothing are unaffected.
