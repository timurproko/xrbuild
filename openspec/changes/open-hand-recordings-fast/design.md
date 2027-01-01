## Decisions

- The reader keeps its interface and refusals. It reads 64 KB blocks once, hashing the same bytes it parses, and validates and
  indexes each event as it goes. Only a file whose header or track descriptor follows its events reads those events a second time (the same exception the spec names).
- An additive optional `observe` argument hands each checked event of a track to a consumer during that same pass. The skeleton
  route and the tile still collect from it, and the first Play judges its events with it, so none of them reads the file again. A viewer asking for a take whose tile job is still queued starts that job at once, so the
  one open makes both. Two cases do read more: a table asked for after a tile-only read has begun reads the take again (the tile
  read cannot feed it), and a newly saved take is hashed once more through one pinned handle after it is linked into the library,
  before anything else is published, because linking changes the file's change time.
- The frame table is compressed-sparse-row: each frame lists only the hands present, each as 63 float32 joints plus its hand
  number (track, side, provider id), so a take with many hands or long gaps costs what it holds. Framing comes from valid joints
  only, thinned to a bounded sample. With several hand tracks each track keeps its own table and the viewer blends every
  track between its own two neighbouring events at the display time, so one track's updates never copy or hold back another's
  hands; the hands are counted as the pass meets them and stop the build at the bound the intake limit implies, so every frame of an
  accepted take is served.
- A table is cached by file identity (size, modification and change time), built once for concurrent requests, reserved in a
  bounded budget once it is built (the hands are counted while the pass collects them, and stop the build at the intake bound) and not kept when it alone exceeds the budget. Background clean-up of a verified journal may hash the take's raw file; that read belongs to clean-up, not to opening a tile or the viewer.
- A still is a small JSON beside the take keyed by the same identity. Opening a tile reads only it (the clean-up above aside); a missing, damaged or stale one
  is rebuilt once by an observing read.
- A journal folder is removed only when it proves it holds nothing the published take lacks (released, not recovered, unlocked,
  hash equal). The remover holds an exclusive claim file inside the folder until it renames the folder away from its recoverable
  name in one step, and deletes only the renamed folder (a copy whose removal failed is removed by the next clean-up of the same take); removals of one folder run one after another, so Delete never meets a
  tile's clean-up half way. Anything else stays for explicit recovery.
- The viewer draws a canvas each display frame from the table, updating React a few times a second, and shows the saved still on
  the same canvas until the table arrives.

## Measured against the plan

- The first Play starts in about 0.7 s on a 22 MB JSON take for now (1.2 s before), not the 0.5 s first aimed for; the remaining cost
  is the plugin API's copy of each recorded event, outside this change. It is still measured and reported, and the changed-file refusal
  is kept. Reaching 0.5 s is a follow-up.
- A very large recording is still delivered to the viewer in one response with every frame; delivering it in bounded batches is a follow-up.
