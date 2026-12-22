## Why

With Sync render with tracking on, a page frame and the next tracking pass compete for the same GPU. The host can order its own frames, but a tracker cannot know when the page's GPU work is done, so it cannot start its pass in the gap. This change gives the tracker that signal; the tracker's use of it is a separate change in the tracker's own repository.

## What Changes

- The plugin ABI goes from 1.3 to 1.4. An input plugin may provide an optional `page_frame_done` callback, appended to its function table.
- The host fires it once per page frame, in order, when a D3D11 event query placed after the frame's GPU copy reports done. A query that has not finished after 100 ms is reported as timed out, so a stuck query never holds a tracker.
- The host makes no GPU query unless a running input provides the callback. Plugins built against ABI 1.0 to 1.3 load and run unchanged.
- Following keeps starting each page frame when the hand frame is published.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: input plugins may receive a page-frame-done signal with a time limit.

## Impact

Plugin authors get a new optional member in `XrbInputApi` and a new struct `XrbPageFrameDoneV1`. A plugin that does not use it sees no change and costs the host nothing.
