## Context

The page already measures its display lead from the host's copy-to-vblank delay and its own sample-to-copy share. Hand latency ends when a tracked hand reaches the page.

## Decisions

- Hand to display adds, for the newest result each page frame sampled, the wait from its arrival to that frame, then the measured page share and host delay. The median covers one second and the reading is empty without the measured delay.
- Hand drops compares the number of valid hands in each tracker result with the number expected. A shortfall that recovers within the page's 400 ms hold counts once per missing hand; a longer gap resets the expectation, so a return is a new hand.
- Both are sent in the existing `core.frame` topic and shown as rows after Hand latency.
