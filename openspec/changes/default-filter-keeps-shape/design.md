## Context

Replaying `rig-2026-10-08.hands` with each part of the old default on its own: per-coordinate One Euro alone changes the shape no more than the tracked hand (7.8 mm p95 at wrist 0.25-0.4 m/s against 8.7 mm), and per-coordinate prediction alone changes it most (15.2 mm). Together they gave 12.9 mm. Predicting the palm rigidly alone did not help: the noise in each finger joint's velocity is the larger part.

## Decisions

- Filter and predict the palm frame as one rigid body; filter and predict fingers in that frame. The palm frame comes from the wrist and the four knuckles.
- Predict finger offsets at 0.6 strength: a lower value keeps shape better but moves a fingertip held still while the palm moves (the touch recording).
- One cutoff for the whole hand, from the mean joint speed with beta doubled. Separate cutoffs for palm and fingers made a fingertip held still wander while the palm moved.
- Fade each joint's prediction with its own speed in the world, as before, so a still fingertip stays still.
- Gestures keep reading raw keypoints; the change cannot move pinch or grab timing.
- Keep the previous filter behind `rigid: false`, used by the tests as the baseline.
