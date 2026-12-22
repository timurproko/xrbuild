## Context

`HandInput` extrapolates the newest tracker pose at a velocity that is cut on stops, and applied every new pose at once. At tracking 60 fps a pose arrives before every 60 fps draw, so every draw carries an equal correction. At tracking 28 fps a pose arrives before every second draw. While a hand accelerates, the velocity estimate trails the hand, so each pose puts the hand further along than the look-ahead drawn before it. A replay of a 1 Hz sweep at tracking 28 fps drew steps of 6, 27, 9 and 27 mm where the hand moved 14 mm per draw.

## Decisions

- **Glide from the last draw, not from the arrival.** `sample` records its display time. When a pose arrives, the joints that draw showed are compared with the pose's own look-ahead at the same display time; the difference fades out linearly over one measured capture interval, which is when the next pose is due. Starting at the pose's arrival instead lost up to 70% of the glide before the first draw could show it.
- **Only after a recent draw.** The glide needs a known arrival time and a draw within one capture interval before it (and at most 50 ms after it, so a seek cannot hold a correction). A hidden page, a page that draws slower than the tracker, a recording without arrival times and `gaps: 'interpolate'` apply the pose at once, as before.
- **At most twice the joint's own movement.** The glide is limited per joint to twice the distance the filtered joint moved since the previous pose; the rest applies at once. A stopped hand has not moved, so its look-ahead still ends at once. Without the limit a stop at 1 m/s at tracking 30 fps stayed 36 mm past the stop.
- **Tracking 60 fps is unchanged.** With one pose per draw the glide has ended by the next draw.
- **A late pose slows the hand later.** Full speed lasts until the measured delay plus 1.5 intervals (was 1 interval), the fade takes one interval (was half) and the ceiling is 150 ms (was 120 ms). Passes of a tracker that shares the GPU vary (95th percentile about twice the median), and with a hold of zero most poses met a hand that was already slowing.
- **Gesture events carry the pose as captured.** `pinchstart`, `pinchend`, `grabstart` and `grabend` raised by a pose report its filtered joints without the glide, as they did before.
- **`expire` is not a draw.** The Smoothing-place stage dropped lost hands by calling `sample` at each capture time, which would have moved the glide's start. It now calls `expire`.

## Risks / Trade-offs

- A hand that stops exactly when a pose is late travels further before it settles: in a replay with irregular passes at tracking 28 fps the mean travel past a stop at 0.8 m/s went from 47 to 50 mm, the worst from 82 to 90 mm.
- The glide adds lag to the correction itself: the root mean square distance to the recorded wrist in the tracking 28 fps replay rose from 11.4 to 11.9 mm.
- The drawn hand now depends on when the page last drew, so two pages that draw at different times show slightly different joints between poses.
- The hand still lags when it starts or reverses, because the pose that shows it is 60 to 90 ms old at tracking 28 fps. Only a faster or steadier tracker shortens that.

## Validation

Replays of the rig recording through a model of the tracker loop (60 fps cameras, each pass takes the newest frame and publishes 35 ms later), drawn at 60 fps: the root mean square change of the wrist's step from one draw to the next while it moves faster than 0.3 m/s fell from 7.1 to 3.5 mm; the recorded wrist's own value is 1.3 mm. Exact tests cover the glide's start, half-way and end, the late-pose hold and limit, and the existing stop and 60 fps tests still pass.
