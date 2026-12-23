## Why

The page now predicts hands to the measured display lead, the time until the frame lights the panel (about 69 ms on a PC
with a 3D display). With the Smoothing layer on, Smoothing predicts in place of the SDK and stopped at its Prediction
setting, at most 50 ms after capture, so its hands still trailed by about the lead: a hand at 1 m/s tracked at 60 fps was
drawn about 5 cm behind where it was when the frame lit the panel.

## What Changes

- The correction sample request carries the page's display lead (`displayLeadMs`), and the hand source passes it to the
  Smoothing-place layer on every display sample.
- Smoothing's Prediction limit moves later by the lead beyond 8 ms, as the SDK's late-pose window does: at a 69 ms lead
  it predicts up to Prediction plus 61 ms after capture. An 8 ms lead, a shorter one or none changes nothing.
- The Prediction hint on the Smoothing card, the hands guide, the correction plugin contract and the Smoothing results
  page say so.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: Smoothing's prediction limit follows the display lead.
- `hand-input`: an owns-smoothing display sample carries the display lead its sample time includes.

## Impact

Only runs with the Smoothing layer on change, and only where the page measures a display lead above 8 ms (a desktop app
on a measuring host). Browsers, older hosts, WebXR and Smoothing off are unchanged. Other owns-smoothing modules receive
the new optional field and may ignore it. The Prediction setting itself is still at most 50 ms at the default lead, so at
tracking 30 fps a pose can be older than it allows when drawn; that is separate work.
