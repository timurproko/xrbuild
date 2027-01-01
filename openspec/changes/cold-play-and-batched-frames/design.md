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
  size of each array) and sent as parts of at most 1 MiB decoded bytes cut from the arrays laid end to end. One build is held at
  a time under a random id, shared by every viewer of that file for two minutes after its last use; another large take waits
  until it has been idle for 15 s or has sent its last part. A part is served only while the take is still the file the build read.
- The viewer fills preallocated float64 and uint32 and float32 arrays from the parts in order and checks the same completeness
  rules as the whole answer. A lost build starts the take again once; a viewer that moved on asks for no more parts.

## Risks

A hold that expires mid-transfer costs one restart. A table beyond what the intake bound allows is still refused as before.
