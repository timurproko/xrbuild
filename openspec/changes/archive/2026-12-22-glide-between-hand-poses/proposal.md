## Why

With tracking near 28 fps beside a page drawing at 60 fps, a hand moving at medium to high speed reads as sticking. Each new tracker pose replaced the drawn look-ahead in one draw, so the draw that took the correction moved far and the draw between two poses moved little: the hand advanced in short and long steps. Tracker passes that share the GPU with the page also vary in length, and a pose that was only slightly late already slowed the hand.

## What Changes

- A new pose moves each drawn joint from where the last draw showed it to the pose's own look-ahead over one tracker interval, instead of at once.
- That glide covers at most twice the joint's own movement since the previous pose, so a hand that stopped still ends its look-ahead at once.
- The look-ahead keeps its speed until the next pose is half a tracker interval overdue, fades out over one interval, and its limit is the measured delay plus 2.5 intervals, at most 150 ms (was 1.5 intervals and 120 ms).
- `HandInput.expire` drops lost hands without counting as a draw.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-display-timeline`: a new pose glides in over one capture interval, and a late pose slows the hand later.

## Impact

People notice it on a hand moving at medium to high speed while tracking runs below about 50 fps: it advances evenly instead of in short and long steps. At tracking 60 fps the drawn hand is unchanged. A hand that stops on a late pose can travel up to one more tracker interval before it settles. Hand mesh plugins still read only the final filtered skeleton.
