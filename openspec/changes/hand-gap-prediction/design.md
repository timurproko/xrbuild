## Context

`HandInput` extrapolates the newest pose at a velocity cut on stops. The look-ahead was capped at a fixed 50 ms and the cap dropped to zero when a hand was missing from the newest pose. Debounce counted poses.

## Decisions

- **Measure, do not configure.** The ingress passes each pose's arrival on the page clock. The delay and capture interval are low-passed per hand; an arrival outside 0 to 200 ms is ignored, so a clock mismatch cannot widen the limit.
- **Full speed until the next pose is due, then a short fade.** Full speed lasts to delay plus one interval (at least 50 ms), then the velocity fades to zero over half an interval, so the drawn hand slows rather than freezes. Total look-ahead is continuous and never falls.
- **Floor of 50 ms keeps 60 fps unchanged.** With a 25 ms delay at 60 fps the limit stays at the old 50 ms; a replay against the previous code differs by 0 mm.
- **Interpolation is opt-in** (`gaps: 'interpolate'`), one interval late, blended from the previous filtered pose to the newest from its arrival.
- **Coasting fades over one interval** from the newest pose's arrival, for a hand missing from it.
- **Debounce in capture time**: the condition must hold for 8 ms from the first pose past a threshold: two poses at any tracking fps up to 125, so headset frames at 72 to 120 fps keep their two-pose delay.
- **Joint gate**: two consistent poses 30 ms apart replace the third-pose rule; at 60 fps this is the same pose.

## Risks / Trade-offs

- A longer look-ahead extrapolates more wrongly when a hand reverses between poses; velocity still ends at once on a sign change.
- The first poses after a tracking gap have no velocity to predict with.

## Validation

Replays of the rig recording resampled to tracking 26, 30 and 60 fps, drawn at 60 fps with each pose 61, 50 and 25 ms late, check repeated draws, stop overshoot and the 60 fps output against the previous code.
