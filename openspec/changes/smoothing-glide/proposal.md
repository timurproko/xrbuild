## Why

With the Smoothing layer on, Smoothing predicts in place of the hand filter, and the filter's glide, which spreads each new
pose's correction over the draws that follow, does not apply. Smoothing applied each new pose at once. Predicting to a
69 ms display lead multiplies the error each pose corrects, so a hand tracked at about 60 fps advanced in uneven steps: a
replay with a PC's own camera arrivals and draw times drew 47% of the moving wrist's steps under half or over 1.5 times its
true step, with a step error of 6.3 mm, where the filter draws 41% and 5.3 mm.

## What Changes

- Smoothing glides each new pose in from where its newest sample drew the hand, by the hand filter's rule: over one capture
  interval, or three at intervals of 20 ms or less, when that draw came within one interval before the pose arrived, and by
  at most twice each joint's own movement since the previous pose.
- One shared module owns that rule for both the filter and Smoothing; the panel serves it with the rest of the SDK.
- The hands guide says Smoothing glides, and the PC timing replay checks Smoothing as well as the filter.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: Smoothing glides a new pose in from its newest draw.

## Impact

Only runs with the Smoothing layer on change. A moving hand tracked at about 60 fps advances as evenly as with Smoothing off.
At slower tracking, where a pose is older than Smoothing's limit when drawn, the hand trails a little more. Smoothing off,
other correction modules and hand mesh plugins, which read only the final filtered skeleton, are unchanged.
