## Why

On a PC whose hand models track at about 60 fps beside a page drawing at 60 fps, a moving hand advanced in small, constant
jumps. A new pose glided its correction in over one capture interval, and a 60 fps page draws about once per pose, so the
next draw already carried the whole correction: each pose re-aimed the look-ahead in one draw. The 69 ms display lead
measured on that PC multiplies the error each pose corrects. A replay with that PC's own camera arrivals and draw times
drew 64% of the moving wrist's steps under half or over 1.5 times its true step, with a step error of 8.9 mm.

## What Changes

- At tracking 50 fps and above (capture intervals of 20 ms or less), a new pose glides its correction in over three capture
  intervals instead of one, so each pose's glide takes over from what is left of the one before.
- Slower tracking keeps the one-interval glide; the draw check, the glide's limit and the display lead are unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-display-timeline`: a new pose glides in over three capture intervals at tracking 50 fps and above.

## Impact

People notice it on a moving hand tracked at 50 fps and above: it advances evenly instead of in small jumps. It trails the
real hand by about 2.5 mm more. Tracking below 50 fps, the Smoothing correction layer, which owns its own prediction, and
hand mesh plugins, which read only the final filtered skeleton, are unchanged.
