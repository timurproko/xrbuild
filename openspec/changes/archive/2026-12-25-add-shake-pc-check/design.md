## Context

The Hands page edits a running app's layers through settings the panel keeps for that run alone and drops when it ends. Sync render with tracking has a launch option and a run route for its values.

## Decision

Each variant is a fresh start, so its 60-second hand timeline holds that variant only. After the start the check sets Sync render's values through the run route, then turns every skeleton layer off and, for the Smoothing variants, turns Smoothing on with the Prediction named and its other settings at their defaults, all through the run-bound settings. The readings skip the first 10 s of each timeline.

Hands lost use the page's Hand drops rule, because the sweep rule that counts lost hands per 100 fast sets is not built: a hand missing from results that kept arriving is a drop when it returns within the page's 400 ms hold and a lost hand when it returns later.

## Risks

A host built before wrist records gives no jitter figures; the log says to use Update and Rebuild. A hand that leaves for good is not counted, since only a return shows a gap.
