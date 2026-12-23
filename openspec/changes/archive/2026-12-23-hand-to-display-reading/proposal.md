## Why

The Performance card's Hand latency ends when a pose reaches the page, about 30 ms on a PC. The whole chain to the display
refresh was about 113 ms in a PC hand timeline, and hands that went missing for a moment froze on screen, so the card
could not show what a person sees.

## What Changes

- The Performance card shows Hand to display: the median over the last second of the time from a pose's camera frame arrival
  to the display refresh that shows it. It is Hand latency, plus the wait before a page frame samples the pose, plus the page's
  share and the host's measured draw-to-vblank delay. Good at 60 ms or less, warn at 100 ms or more; dimmed where the host
  gives no measured delay. It excludes the camera's exposure and the panel's scan-out.
- The card shows Hand drops: over the last minute, the times a tracked hand went missing from the tracker's results and came back
  within the page's hold (400 ms).

## Capabilities

### Modified Capabilities

- `debug-module`: two more Performance card rows after Hand latency.
