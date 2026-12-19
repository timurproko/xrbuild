## Context

Correction modules were either `owns-smoothing` or `pre-filter`; both run before the SDK's own pose consumers. A layer that fixes orientations has to see the joints the SDK finally produces, and again on predicted joints, because prediction moves joints off any constraint set.

## Decisions

- A `post-filter` module never replaces the SDK filter. `HandInput` calls a finalizer per hand after smoothing, before pinch and curl updates, so gestures and `rawKeypoints` carry the constrained joints. The previous unconstrained raw joints are kept for prediction velocity, so a clamp never reads as motion.
- The ingress `sample()` constrains the joints it is about to show, through the same stage, so the 2 ms allowance and the 3-failure latch apply to both calls.
- The solver starts from the angles measured in the incoming joints (the decomposition is exact) instead of the last frame's, so a dropped frame cannot leave a stale start. Three damped iterations on six angles per finger, then a hard stop 8 degrees beyond each soft limit.
- Core only. A plugin declaring `post-filter` is refused, because the layer rebuilds joints and a plugin has no reviewed bound on how.
- Smoothing settings version 2 drops Finger hinge. Migration runs where a choice is read, so the page, a run and a preset see one schema.
- Thumb frame constants (rest direction and hinge axis in palm coordinates) come from the rig recording's medians; a left hand mirrors them.

## Risks

- Still tips jitter about 4 percent above the input, and the thumb axis step while straight is 6 degrees against 5 degrees. Both are recorded with their numbers in the results document.
- Cost is 0.048 to 0.054 ms per hand per call through the stage, at the 0.05 ms target for one call within run-to-run noise; after Off a hand makes three calls per frame, about 0.14 to 0.16 ms per hand per frame.
