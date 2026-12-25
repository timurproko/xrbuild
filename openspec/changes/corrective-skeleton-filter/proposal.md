# Proposal

## Why

Hands drawn through the Smoothing layer jump and jitter. Its One Euro core opens to about 27 Hz at 0.3 m/s, its prediction velocity comes from raw frame differences multiplied by 50 to 100 ms, and it has no model of the Tracker noise.

## What Changes

- Rebuild Smoothing as a per-hand state estimator updated at each pose's capture time, with measurement noise that grows with the hand's speed, process noise from hand dynamics and outlier rejection by innovation.
- Each draw predicts to its display time from the estimated velocity. A Prediction share of the display lead scales the guess beyond the draw, and the estimate's uncertainty limits it while a moving hand is still kept up for the hand filter's late-pose window.
- Replace Palm steadiness, Finger steadiness and Prediction (ms) with Steadiness, Responsiveness and Prediction (percent). Settings version 3 migrates version 2 choices: a saved Prediction above 0 ms becomes 100%, as it predicted to the display time before.
- Show live tracker noise, drawn jitter and lag on the Smoothing layer card.

## Capabilities

### Modified Capabilities

- `hands-module`: Smoothing settings, their version 3 migration and live readouts.
- `hand-postprocessing`: Smoothing's six settings and its estimate-based prediction.

## Impact

Runtime Smoothing correction, the Hands layer card and the replay tests. Meshes still read only the final skeleton.
