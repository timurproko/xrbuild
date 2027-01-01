## Why

Opening a saved Hands take read its whole file three times, a byte at a time, and the viewer then rebuilt every pose in the
page. A 19 MB take took about 17 seconds to show its first pose and played at about two poses a second. People should
open a take in about a second and see every recorded frame play smoothly.

## What Changes

- The reader builds the index, runs its checks and hashes in one pass over 64 KB blocks. The file format, the reader
  interface and its refusals do not change.
- The Recorder serves a take's frames as one float32 table, kept by file content so In, Out and rename never re-read it,
  and saves a small tile still beside each take.
- The Recordings viewer draws the table on a canvas every display frame, blending the recorded frames around the time.
- A take's journal folder is removed once the take is published and verified, and with the take on Delete.

## Impact

Affects `hand-recorder` and the Recordings viewer. Saved takes are never converted or deleted. Crash recovery, replay
authorization and the viewer's look are unchanged.
