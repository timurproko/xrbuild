## Container

`XRTAKE4\n`, a head frame (u32 length, JSON, crc32) holding the v3 header fields, tracks, clocks, provenance and the writer's owner, then chunks, then an index frame and a seal.
A chunk is `CHNK` + compressed size, raw size, event count and crc32 of the compressed bytes, then deflate-raw records (Node zlib, no new dependency). A chunk holds the events of one second, or fewer when the second would pass 8,192 events or 1 MiB of records; a reader refuses more than those or more than 4 MiB inflated, so the objects built from one chunk are bounded. Chunks are self-contained, so any chunk decodes alone.
The index frame (`XIDX`) lists each chunk's offset, sizes, event count, time and clip-sequence range, and the final duration, completeness and stop reason. The seal (`XEND` + the index length) ends the file and, with the index, is its footer: a file that has the footer is a finished file, a file that lacks it was cut short. The reader looks for the footer by the seal, or by the index the last four bytes point at, so damage to the seal's own bytes cannot make a finished file read as cut short.

## Records

Side records (gaps, mouse, keyboard, state) are compact JSON, kept in order with frames. Native hand frames store times, sequence, rate, capability bits and per hand id, handedness, flags, float32 keypoints, scores, pinch positions, grab and palm. WebXR hand frames store a validity mask per hand and float32 positions for valid joints only; radius and emulated flags are written only when they change inside a chunk.

## Journal

Chunks are appended and synced as the watermark passes each second. A file without its footer, or with a torn last chunk, opens as an interrupted take holding every complete chunk. A file with its footer and any damage is refused. Finishing takes the library lock, writes the index and seal, syncs, verifies the close and publishes under that one hold, and a failed sync removes the seal again; recovery needs the same lock, so it meets a finished file only after its writer has let go. A stop before already synced chunks recompresses the kept events into a staged copy with a unique name that is renamed over the file; the writer checks at each step that the file and the copy are still the ones it made. The metadata records the file's SHA-256 and which file a take is in follows its `format`. Recovery of an abandoned `.xrtake` publishes it under the name in its index, or "Recovered take", after the owner liveness check, which a finished file needs no more. Legacy `.partial` journals of older captures are still recovered, chosen when no committed `.xrtake` take names the file.

Crash loss: the approved plan fixes one-second chunks and a one-second loss limit. Under the production 500 ms lateness allowance and 250 ms checkpoint cadence a chunk becomes durable about 1.5 to 1.75 s after its first event, so a kill can cost that much. Shorter durable blocks inside one-second seek groups would meet both at some cost in size; that is left to the captain's decision and not built here.

## Reading

One sequential scan hashes each byte once and decodes each chunk once, running the fast frame validator on frames (it applies the track's event-size budget as the writer and a v3 reader do) and the full event validator on side records. Only chunk positions and checkpoint locations are kept. Events are then served by inflating the chunks a range needs, at most two at a time, and the file is checked again for changes after a checkpoint is read. Player normalisation no longer serialises an event to size it when a cheap upper bound is already under the limit.

## Rejected

- Quantising positions: loses data for a gain that deflate already gives on float32.
- Converting old takes: not asked for and unsafe to do silently.
