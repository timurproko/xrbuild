## Context

Smoothing's One Euro core opened wide at moderate speed and predicted from raw frame differences, so a hand tracked at a low rate jumped and jittered.

## Decision

Each hand carries constant-velocity estimators for the palm origin, the palm rotation and the 15 finger bone directions in the palm frame, updated at each pose's capture time. Measurement noise grows with speed, process noise comes from hand dynamics, and an innovation gate at six deviations holds outliers; three doubts in a row reseed the estimate. Rest damping tightens the estimate while a quantity is nearly still. Each draw predicts to its display time: the look-ahead is the display lead scaled by Prediction, never less than the late-pose window keeps up, and shrunk where the estimate is uncertain.

## Risks

- A resting fingertip reads 0.056 mm above the no-layer path (0.369 against 0.313 mm). Most of the gap is the look-ahead: a resting finger's estimated rate is mostly noise, and carrying it to the draw adds 0.043 mm (0.326 mm at Prediction 0). Fading the look-ahead by speed closed the gap only at a price: from 2 to 5 rad/s it reached 0.338 mm with angle jumps up from 9 to 14, from 3 to 6 rad/s it reached 0.313 mm with a curling finger trailing 9 to 14 mm and 14 jumps, and a quadratic fade to 24 rad/s reached 0.247 mm with a curl trailing 31 to 47 mm. None was kept, and the gap is accepted.
- The two-hand capture call has a P99 of 2.4 to 2.8 ms against the 2 ms allowance, above the default branch's 2.0 to 2.3 ms in back-to-back runs: the new kernel adds 0.1 to 0.2 ms of its own work on top of the shared bone-length learner's cost. Live in Chrome, 2, 3 and 2 of 480 two-hand frames were bypassed against 3, 3 and 1 on the default branch. A cheaper learner is the planned way under the allowance; it is filed, not started.
