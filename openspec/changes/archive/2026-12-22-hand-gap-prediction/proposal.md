## Why

At tracking 26 to 32 fps a tracker result arrives 35 to 61 ms after its camera frame. The page's hand input predicted at most 50 ms past arrival, so most draws hit the limit, the hand stopped between poses and then jumped. This happens with any tracker model.

## What Changes

- The prediction limit follows the measured capture-to-arrival delay plus 1.5 tracker intervals, at most 120 ms, and the look-ahead fades out over half an interval after the next pose is due.
- An option draws the hand one tracker interval late, blended between the last two poses, instead of predicting.
- A hand missing from one pose keeps a fading look-ahead instead of losing it at once.
- Pinch and grab debounce and the Smoothing layer's joint-gate recovery count capture time, not poses; the velocity reset already did.
- The SDK options `pinchEnterFrames`, `pinchExitFrames`, `grabEnterFrames` and `grabExitFrames` become `pinchEnterMs`, `pinchExitMs`, `grabEnterMs` and `grabExitMs`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-display-timeline`: hand poses between tracker poses follow the measured delay and capture interval.

## Impact

People notice it on a fast hand at tracking below 40 fps, where the hand keeps moving between poses. At tracking 60 fps the drawn hand is unchanged. Hand mesh plugins still read only the final filtered skeleton.
