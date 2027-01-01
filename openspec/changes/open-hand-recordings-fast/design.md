## Decisions

- The reader keeps its interface and refusals. It reads 64 KB blocks once, hashing the same bytes it parses, and validates and
  indexes each event as it goes. Only a file whose header or track descriptor follows its events reads those events a second time.
- An additive optional `observe` argument hands each checked event of a track to a consumer during that same pass. The skeleton
  route and the tile still collect from it, and the first Play judges its events with it, so none of them reads the file again.
- The frame table is compressed-sparse-row: each frame lists only the hands present, each as 63 float32 joints plus its hand
  number (track, side, provider id), so a take with many hands or long gaps costs what it holds. Framing comes from valid joints
  only, thinned to a bounded sample.
- A table is cached by file identity (size, modification and change time), built once for concurrent requests, reserved in a
  bounded budget before it is built and not kept when it alone exceeds the budget.
- A still is a small JSON beside the take keyed by the same identity. Opening a tile reads only it; a missing, damaged or stale one
  is rebuilt once by an observing read.
- A journal folder is removed only when it proves it holds nothing the published take lacks (released, not recovered, unlocked,
  hash equal). Anything else stays for explicit recovery.
- The viewer draws a canvas each display frame from the table, updating React a few times a second, and shows the saved still on
  the same canvas until the table arrives.

## Measured against the plan

- The first Play was measured at about 0.7 s on a 22 MB native take (1.2 s before), not the 0.5 s aimed for; the remaining cost
  is the plugin API's copy of each recorded event, outside this change.
