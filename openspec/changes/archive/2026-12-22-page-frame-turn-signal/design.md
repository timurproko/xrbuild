## Context

A tracker and the page's frames share one GPU. The host starts page frames at the hand frame's publication, but the tracker cannot see when a page frame's GPU copy is done, so it cannot start its next pass in the gap.

## Goals / Non-Goals

**Goals:** an optional, bounded signal that an input plugin can use to take turns with page frames, without affecting plugins that ignore it.

**Non-goals:** the tracker's use of the signal, which lives in the tracker's own repository; measuring the page's full GPU work beyond the copy.

## Decisions

- **Appended optional table member.** `page_frame_done` is the last member of `XrbInputApi` and the ABI minor goes to 4. The host accepts tables that end before it and calls it only when the table covers it and it is non-NULL.
- **One D3D11 event query per frame, after the copy.** It reports the copy, not all of the page's GPU work. A ring of 16 queries is reused by frame id; a newer frame beyond 16 reports the oldest as lost.
- **Polled from the main loop, every millisecond while a frame is waiting, in order.** Frames report oldest first. A frame unfinished at the first poll 100 ms or more after queueing reports timed out, so the host never waits on a stuck query; a plugin caps its own wait and never blocks on the signal.
- **No cost without a user.** The host installs the callback only for inputs whose start succeeded and that set the member, and clears it before inputs stop.
