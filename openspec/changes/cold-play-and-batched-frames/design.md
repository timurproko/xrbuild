# Design

## Context

An earlier change cut first Play from about 0.7 s to 0.42 to 0.52 s on one generated take. What remains is the open's single
read and parse and, for each event, the codec's bounded copy and deep freeze made only to be discarded.

## Decisions

- `RecordedInputCodecs.check(value, track)` runs the same judgement as `event()` (shape, ranges, per-kind validator) and measures
  the same node, depth, string and byte bounds in place. It is for values already parsed from a verified file, which cannot hold
  getters or prototypes, and it returns nothing. `event()` keeps copying and freezing and is what delivery uses.
- The normalizer's `judge(record)` builds the same envelope as `event(record)` and calls `check`; Play's preflight uses `judge`.
- The skeleton route keeps the raw table in its kept set (it used to keep its base64) and encodes at delivery. A table of at
  most 4 MiB of array bytes is encoded whole. A larger one is held for two minutes under a random build id (at most two holds),
  described by the first answer (numbers plus the byte size of each array), and then sent as parts of at most 1 MiB cut from the
  arrays laid end to end. A part is served only while the take is still the file the build read; the last part releases the hold.
- The viewer fills preallocated float64 and uint32 and float32 arrays from the parts in order and checks the same completeness
  rules as the whole answer. A lost build starts the take again once; a viewer that moved on asks for no more parts.

## Risks

A hold that expires mid-transfer costs one restart. A table beyond what the intake bound allows is still refused as before.
