# Tasks — first capture PR only

Plan approval is required before code. The generic revision-3 playback pin is not yet available; task 1.1 is an explicit implementation gate, not permission to invent it. C2-C5 in design.md are later separately planned PRs and are not tracked outcomes here.

## 1. Typed multi-track format and bounded reader preserve the v2 hand codec

- [ ] 1.1 Agree and record the shared playback owner's approved revision-3 commit and actual exported type names, including text effect roles, global event frontier, idle tracks and partial prefixes; completion is the explicit pin/projection agreement in design.md before implementation.
- [ ] 1.2 Add plugin-local v3 codec/descriptor/timing/boundary validation and separate mouse/keyboard codecs while retaining existing v2 validation and signed-zero behavior; verify with input-format.test.mjs covering the reference JSON, typing, empty/repeated hands and invalid versions/identities/units.
- [ ] 1.3 Add bounded streaming preflight, pinned-file cursors and cross-track iterator ordered by offset/ordinal with at most two decoded payloads globally; verify input-reader.test.mjs covers delayed/equal-time sources, timing bijection, changed files, finite bounds, malformed tails and peak allocation counters.
- [ ] 1.4 Document the v3 schema, byte/count/track bounds, source-clock evidence, active-time units and v2 compatibility in the plugin README; verify examples against the new validators and run only the outcome-1 focused commands listed in design.md.

## 2. Bounded journal writer publishes immutable raw files and metadata exactly once

- [ ] 2.1 Add contained exclusive take journals, generation/phase manifest, length/checksum framing, byte/count reservation and independent terminal latch; verify capture-writer.test.mjs forces short writes, queue/record/byte bounds and preserves admitted raw numeric/text evidence.
- [ ] 2.2 Add one finish promise per take and streaming per-track assembly with validated synced raw publication followed by the existing sidecar visibility commit; verify duplicate/concurrent finish, no-replace conflicts, disk-full and sync/link/rename/metadata failures leave at most one row.
- [ ] 2.3 Measure maximum 255-hand encoded records, 1000-Hz mixed fixtures, queue memory and existing 512-MiB/600000-record ceilings; capture-writer.test.mjs must assert bounded admission and report measurements without coalescing or whole-clip allocation.
- [ ] 2.4 Document one-second checkpoint loss allowance, platform-specific sync guarantees, finalization states and failure retention; run the outcome-2 focused command and retain no personal input fixtures or payload logs.

## 3. Explicit partial recovery reconciles library publication without passive changes

- [ ] 3.1 Add explicit UUID-scoped recovery and maintenance CLI with contained paths, owner/process-start/generation checks and narrow offline confirmation; verify capture-recovery.test.mjs refuses live/unknown owners, PID reuse, foreign locks and linked paths without altering unrelated data.
- [ ] 3.2 Recover only complete verified prefixes with incomplete reason and original evidence; verify torn/checksum-invalid tails, empty/zero-duration prefixes, clock boundaries and immutable hash conflicts through isolated crash fixtures.
- [ ] 3.3 Reconcile raw-before-meta and meta-before-cleanup interruptions idempotently; verify repeated recovery returns the same committed entry, leaves diagnosis journals intact and library.test.mjs preserves passive inventory, revision/active-file guards and sidecar seconds.
- [ ] 3.4 Document the exact recovery CLI and explicit cleanup/lock guidance without adding panel UI; run the outcome-3 focused commands and demonstrate storage helpers leave production Record/Play/Stop disabled and create no device or source session.
