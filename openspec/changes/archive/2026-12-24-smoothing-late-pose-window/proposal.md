## Why

With the Smoothing layer on, Smoothing predicts in place of the SDK's hand filter but stopped its look-ahead at its
Prediction setting (at most 50 ms after capture, plus the display lead beyond 8 ms). At tracking 26 to 32 fps poses are
older than that when drawn, so the hand trailed until the next pose arrived: in a replay at a 69 ms display lead, a hand at
1 m/s was drawn about 31 mm behind at tracking 30 fps and 53 mm behind at 26 fps, where Smoothing off keeps it within 2 mm.
Smoothing off follows the measured capture-to-arrival delay instead.

## What Changes

- The hand filter's late-pose window (its full-speed look-ahead up to the measured delay plus 1.5 tracker intervals, the
  fade over one interval and the 150 ms ceiling) moves into one shared module, which the panel serves. The filter calls it
  with no change in behavior.
- Smoothing predicts through that window with its Prediction setting as the floor, the delay and interval it measures
  itself, and the display lead beyond 8 ms. Prediction 0 still turns its prediction off.
- The Prediction hint on the Smoothing card, the hands guide, the correction plugin contract and the Smoothing results page
  say Prediction is the least look-ahead, and the PC timing replay checks Smoothing against the filter at slower tracking.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: Smoothing's look-ahead follows the hand filter's late-pose window with Prediction as its floor.

## Impact

Only runs with the Smoothing layer on change, and only where poses arrive later than at tracking 60 fps or a pose is late:
at 60 fps the window starts where the old limit was and adds the filter's fade over one interval. Smoothing off and hand
mesh plugins, which read only the final filtered skeleton, are unchanged. A dead stop at slow tracking overshoots further
until the stopped pose arrives, as it does with Smoothing off.
