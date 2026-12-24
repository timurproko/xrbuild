## Why

The page now predicts hands to the measured display lead, the time until the frame lights the panel (about 69 ms on a PC
with a 3D display). With the Smoothing layer on, Smoothing predicts in place of the SDK and stopped at its Prediction
setting, at most 50 ms after capture, so its hands still trailed by about the lead: a hand at 1 m/s tracked at 60 fps was
drawn about 5 cm behind where it was when the frame lit the panel.

Predicting further ahead makes each new pose's correction larger, and Smoothing applied it at once: the hand filter's glide,
which spreads it over the draws that follow, does not apply where Smoothing predicts in its place. A replay with a PC's own
camera arrivals and draw times at a 69 ms lead drew 47% of the moving wrist's steps under half or over 1.5 times its true
step, with a step error of 6.3 mm, where the filter draws 41% and 5.3 mm.

## What Changes

- The correction sample request carries the page's display lead (`displayLeadMs`), and the hand source passes it to the
  Smoothing-place layer on every display sample.
- Smoothing's Prediction limit moves later by the lead beyond 8 ms, as the SDK's late-pose window does: at a 69 ms lead
  it predicts up to Prediction plus 61 ms after capture. An 8 ms lead or a shorter one gives the same joints as none.
- Smoothing glides each new pose in from where its newest sample drew the hand, by the hand filter's rule: over one capture
  interval, or three at intervals of 20 ms or less, when that draw came within one interval before the pose arrived, and by
  at most twice each joint's own movement since the previous pose. One shared module owns that rule for both.
- The Prediction hint on the Smoothing card, the hands guide, the correction plugin contract and the Smoothing results
  page say so, and the PC timing replay checks Smoothing as well as the filter.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: Smoothing's prediction limit follows the display lead, and Smoothing glides a new pose in.
- `hand-input`: an owns-smoothing display sample carries the display lead its sample time includes.

## Impact

Only runs with the Smoothing layer on change. The longer limit applies only where the page measures a display lead above
8 ms (a desktop app on a measuring host); the glide applies at every lead. Smoothing off and hand mesh plugins, which read
only the final filtered skeleton, are unchanged. Other owns-smoothing modules receive
the new optional field and may ignore it. The Prediction setting itself is still at most 50 ms at the default lead, so at
tracking 30 fps a pose can be older than it allows when drawn; that is separate work.
