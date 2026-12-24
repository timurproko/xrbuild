## Context

The SDK's hand filter predicts each pose to the display time through its late-pose window: the look-ahead keeps the pose's
speed until the next pose is half an interval overdue (the measured capture-to-arrival delay plus 1.5 tracker intervals,
never before `maxPredictionMs`), fades out over one interval, stops at 150 ms at most, and moves out by the display lead
beyond 8 ms. With the Smoothing layer on, Smoothing predicts in place of the filter and stopped at its Prediction setting
plus the lead beyond 8 ms, with no fade. At tracking 60 fps that matches the window; at 26 to 32 fps the window reaches
40 to 50 ms further.

## Goals / Non-Goals

**Goals:** with Smoothing on at tracking 26 to 32 fps, a moving hand is drawn as close to where it is when the frame lights
the panel as with Smoothing off; the filter's behavior stays the same.

**Non-goals:** a new setting; changing the window itself; changing the glide.

## Decisions

- **One owner for the window.** A leaf module holds the window's constants (the nominal interval, the plausible delay
  limit, the timing smoothing, the hold and fade intervals and the 150 ms ceiling) and two functions: where the
  full-speed look-ahead ends and where it stops, and the look-ahead at a given pose age. The filter and Smoothing both call
  it. Smoothing loads lazily and may import leaf modules, as it does the glide's.
- **Prediction becomes the floor.** Smoothing passes its Prediction setting where the filter passes `maxPredictionMs`,
  which is already a floor. A higher maximum would leave the look-ahead fixed while slower poses arrive later, which the
  goal rules out. Prediction 0 predicts nothing, as `maxPredictionMs` 0 does for the filter.
- **Smoothing measures its own delay.** Each capture's arrival time less its capture time, when between 0 and 200 ms,
  moves Smoothing's measured delay by a quarter of the difference, as the filter's is. Until a hand has two consecutive
  poses its interval is 60 fps'.
- **The kernel no longer limits.** `poseJoints` predicts by the look-ahead it is given; Smoothing limits it through the
  window, for the draw and for the glide's start, which uses the draw's own display lead.

## Risks / Trade-offs

- A dead stop at slow tracking overshoots further until the stopped pose arrives, as with Smoothing off: in a replay at
  1 m/s and a 69 ms lead, up to 139 mm at tracking 30 fps (109 mm before) and 156 mm at 26 fps (103 mm before), under 2 mm
  once the stopped pose arrived.
- A pose that is late past its window still fades out over one interval instead of stopping at once; at 60 fps that
  carries a stale pose half an interval further than before.
