## Container

`XRTAKE4\n`, a head frame (u32 length, JSON, crc32) holding the v3 header fields, tracks, clocks, provenance and the writer's owner, then chunks, then an index frame.
A chunk is `CHNK` + compressed size, raw size, event count and crc32 of the compressed bytes, then deflate-raw records (Node zlib, no new dependency). Chunks are keyed by `floor(offsetMs / 1000)` and are self-contained, so any chunk decodes alone.
The index frame (`XIDX`) lists each chunk's offset, sizes, event count, time and clip-sequence range, and the final duration, completeness and stop reason.

## Records

Side records (gaps, mouse, keyboard, state) are compact JSON, kept in order with frames. Native hand frames store times, sequence, rate, capability bits and per hand id, handedness, flags, float32 keypoints, scores, pinch positions, grab and palm. WebXR hand frames store a validity mask per hand and float32 positions for valid joints only; radius and emulated flags are written only when they change inside a chunk.

## Journal

Chunks are appended and synced as the watermark passes each second. A file without an index, or with a torn last chunk, opens as an interrupted take holding every complete chunk. A file with an index and a damaged chunk is refused. Recovery of an abandoned `.xrtake` publishes it as "Recovered take" after the owner liveness check. Legacy `.partial` journals of older captures are still recovered.

## Reading

One sequential scan hashes each byte once and decodes each chunk once, running the fast frame validator on frames and the full event validator on side records. Events are then served from memory or by re-inflating one chunk. Player normalisation no longer serialises an event to size it when a cheap upper bound is already under the limit.

## Rejected

- Quantising positions: loses data for a gain that deflate already gives on float32.
- Converting old takes: not asked for and unsafe to do silently.
