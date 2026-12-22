## Why

On a desktop run a hand tracker and the page share one GPU. With Sync render with tracking on, the governor only lowers the page limit, while the browser still draws frames on its own timer, so a frame and a tracking pass overlap and both slow down. Tracking stays below its target and the page loses frames with little gain.

## What Changes

- A host that starts with Sync render with tracking on drives the page's frames itself and wakes its main loop from a swap-chain frame-latency wait, so it no longer blocks in Present once per display refresh.
- Frames come from a clock at the page limit. When a live tracker is starved (below the Tracking target while busy for a second), the host issues one page frame per tracking pass instead, between the page limit and the Render target.
- Following a tracker is a trial: it is dropped when tracking gains under 3 Hz in three seconds and retried after a growing backoff, and the clock returns after five seconds at 58 Hz or more.
- The host log reports page frames issued, tracking passes and pass time every five seconds, and the painted page rate.
- With the switch off at launch, or with no tracker, nothing changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: The governor starts page frames in step with tracking passes when tracking is starved.

## Impact

People notice this only on a desktop run with a slow camera tracker and the switch on. Page frame rate may be 3 to 6 percent lower with the switch on when nothing is starved. The setting takes effect at launch; turning the switch on during a run changes only the limits. A frame can still run into the next pass because of browser frame latency; fixing that needs the tracker to wait for the frame and is not part of this change.
