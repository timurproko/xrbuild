# Design

## Context

An earlier change cut first Play from about 0.7 s to 0.42 to 0.52 s on one generated take. What remains is the open's single
read and parse and, for each event, the codec's bounded copy and deep freeze made only to be discarded.

## Decisions

- `RecordedInputCodecs.check(value, track)` runs the same judgement as `event()` (shape, ranges, per-kind validator) and measures
  the same node, depth, string and byte bounds in place. It is for values already parsed from a verified file, which cannot hold
  getters or prototypes, and it returns nothing. `event()` keeps copying and freezing and is what delivery uses.
- The normalizer's `judge(record)` builds the same envelope as `event(record)` and calls `check`; Play's preflight uses `judge`.
- The skeleton route keeps the whole encoded answer of a table of at most 4 MiB of array bytes, as before. A larger table is
  kept as its arrays (joints copied to exact size) within the same budget, described by the first answer (numbers plus the byte
  size of each array) and sent as parts of at most 1 MiB decoded bytes cut from the arrays laid end to end. One table is held at
  a time; each viewer gets its own transfer id on the shared hold, and the hold is released only when no transfer remains, after
  two minutes without use, or at close. A table held by a transfer stays charged to the kept set until it is released. While one is held, another take's build is stopped
  once its arrays pass one batch and dropped; that take then waits for the slot outside the build queue, holding nothing, until the
  held one has been idle for 15 s or has no transfer left, and is built whole. Ordinary takes and new viewers of the held table are
  not delayed by it; close stops the wait. A part is served only while the take is still the file the build read.
- The viewer fills preallocated float64 and uint32 and float32 arrays from the parts in order and checks the same completeness
  rules as the whole answer. A lost build starts the take again once; a viewer that moved on asks for no more parts and gives its transfer up on the same route, so the table is let go with the last transfer and the next take does not wait for the idle timer.

## Risks

A hold that expires mid-transfer costs one restart. A table beyond what the intake bound allows is still refused as before.
