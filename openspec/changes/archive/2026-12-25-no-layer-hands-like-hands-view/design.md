## Context

`HandInput.sample(t)` extrapolates the newest pose to `t` with the frame-difference velocity of the last two poses. The app passed `now + displayLead`, 65 to 83 ms past capture; the Hands view passes its frame time with the default 8 ms lead, 15 to 23 ms past capture.

## Decision

`handSampleTarget(drawMs, displayLeadMs, corrected)` returns the sample time and the lead the hand ingress is given. With a correction stage it returns `drawMs + displayLeadMs` and the display lead. Without one it returns `drawMs` and the default lead. The timeline records the returned target, and the mesh client receives it as the hand sample time.

## Risks

- A hand without a layer trails about 50 ms more than before. A layer that predicts (Smoothing) is the way to get the lead back.
- Eyes keep the display-time prediction, so a hand and an eye pose are sampled 65 to 83 ms apart.
