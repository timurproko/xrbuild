# Tasks — approved storage foundation

Pinned recordedInputV1 revision 3 at 2ab4cfb870c3d5914a8a1df93983b56709ba284f. Capture owns the only file reader; shared contract corrections R1-R3 and moving approved UI into slice 2 are recorded in design.md. Production source acquisition/UI are outside this PR.

## 1. Typed multi-track format and bounded reader preserve the v2 hand codec

- [ ] 1.1 Align/pin revision 3, concrete schema, reader ownership and active-time/explicit-recovery decisions; verify the aligned design and reference example agree with the implemented validators.
- [ ] 1.2 Implement checked owned/frozen hand/mouse/keyboard event and checkpoint/gap/clock schemas; verify input-format.test.mjs covers raw precision, text routes, empty tracks, bounds and invalid fields/state.
- [ ] 1.3 Implement one bounded streaming v2/v3 reader, global merge, supported-track projection, checkpoint lookup and pinned file identity; verify input-reader.test.mjs covers chunked JSON, order, partials and changed files.
- [ ] 1.4 Document the concrete reader/format API and limits; run only named outcome-1 tests and validate the committed synthetic reference.

## 2. Bounded journal writer publishes immutable raw files and metadata exactly once

- [ ] 2.1 Implement bounded candidate admission, watermark ordering, sequence assignment and explicit lateness/overflow terminal state; verify capture-writer.test.mjs includes mixed/equal-time cases and queue memory counters.
- [ ] 2.2 Implement checked journals/durable checkpoints and idempotent streaming finalization with raw-before-sidecar visibility; verify short writes, disk faults, concurrent finish and no-replace conflicts.
- [ ] 2.3 Measure maximum 255-hand encoded records and 1000-Hz synthetic movement; verify aggregate byte/count ceilings and honest refusal without thinning or whole-clip allocation.
- [ ] 2.4 Document durability/checkpoint cadence and production lifecycle ownership; run the named writer tests with no real input/devices.

## 3. Explicit partial recovery reconciles library publication without passive changes

- [ ] 3.1 Implement explicit UUID/generation-scoped maintenance recovery and owner checks; verify live/unknown/PID-reused owners, foreign locks and linked paths refuse.
- [ ] 3.2 Implement durable verified-prefix recovery and publication-phase reconciliation; verify crash/torn/checksum faults and repeated raw-before-meta/meta-before-cleanup recovery preserve one UUID and incomplete evidence.
- [ ] 3.3 Document the recovery CLI and retained-journal/unknown-lock handling; verify recovery/library tests, sidecar seconds and passive inventory behavior.
- [ ] 3.4 Run public-build and embedded-boundary job test steps in isolated scratch roots, record exact commands/results and exact-head CI snapshot; confirm no production controls/acquisition changed and all disposable processes stopped.
