## Context

Smoothing's One Euro core opened wide at moderate speed and predicted from raw frame differences, so a hand tracked at a low rate jumped and jittered.

## Decision

Each hand carries constant-velocity estimators for the palm origin, the palm rotation and the 15 finger bone directions in the palm frame, updated at each pose's capture time. Measurement noise grows with speed, process noise comes from hand dynamics, and an innovation gate at six deviations holds outliers; three doubts in a row reseed the estimate. Rest damping tightens the estimate while a quantity is nearly still. Each draw predicts to its display time: the look-ahead is the display lead scaled by Prediction, never less than the late-pose window keeps up, and shrunk where the estimate is uncertain.

## Risks

- A resting fingertip reads 0.056 mm above the no-layer path, because the estimated rate of a resting finger is noise that look-ahead carries to the draw. Fading it held back real finger motion by 31 to 47 mm, so the gap is kept.
- The two-hand capture call sits about 5 percent over the 2 ms allowance, as on the default branch; the cost is in the shared bone-length learner.
