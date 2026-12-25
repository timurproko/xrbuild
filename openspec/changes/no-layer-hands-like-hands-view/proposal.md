# Proposal

## Why

With no correction layer, a running app drew the tracked hands 65 to 83 ms past capture, to the moment the frame lights the panel, with a speed taken from differences of noisy poses. That magnified the tracker's own noise: replaying check 10 wrists, the moving wrist shook 7.5 mm (default present) and 5.9 mm (next-refresh present), against 2.9 and 2.6 mm on the Hands view path, which samples at its own draw time with the default 8 ms lead.

## What Changes

- With no correction stage, the app samples live hands at the draw time with the default lead, as the Hands view does.
- The timeline's sample target for such a draw is the draw time.
- With a correction stage, hands are still sampled at the display time and the stage still receives the display lead.
- Eyes, WebXR, gap guessing and the glide are unchanged. No smoothing is added.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-runtime`: live hands without a correction layer are sampled at the draw time.
- `hand-display-timeline`: the display-time prediction applies to a correction stage; the recorded sample target follows the target used.

## Impact

`packages/runtime/src/index.ts` and `display-lead.ts`; `docs/hands.md`; a replay test. A hand without a layer is drawn about 50 ms earlier in its own time, so it trails the real hand by about that much more, and shakes at the tracker's own level.
