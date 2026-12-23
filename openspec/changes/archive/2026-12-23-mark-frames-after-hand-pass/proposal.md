## Why

A tracker that waits for each page frame's GPU copy (`page_frame_done`) cannot tell a frame the host started for its latest hand frame from one it started on the clock or the Render floor. It needs that to choose its turn.

## What Changes

- The plugin ABI goes from 1.4 to 1.5. `XrbPageFrameDoneV1` gains `after_hand_pass` and a reserved word at its end.
- The host sets `after_hand_pass` to 1 for a frame it started because a published hand frame of the followed input was waiting, and to 0 for a clock frame, a Render-floor frame, a frame that stopped waiting for the hand frame, and a frame the host did not start.
- A plugin reads the field only where the event's `size` reaches it; a plugin built for 1.4 loads and runs unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: the page-frame-done event says whether a hand pass started the frame.

## Impact

Plugin authors get one appended field. The tracker's use of it is a separate change in the tracker's own repository.
