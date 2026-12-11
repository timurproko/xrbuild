# Storage foundation acceptance

## Delivered

- One `input-recording-reader` component export: bounded v2/v3 preflight, typed per-track event streams, checkpoint lookup, global merge/projection and pinned content identity. Capture validation and playback consume the same reader.
- Owned checked hand/mouse/keyboard codecs retain signed zero, original clocks, empty hands/tracks, text route/transaction identity and explicit unknown state. Standalone v2 bytes are not rewritten.
- Bounded synchronous admission and caller-driven watermark, durable checksummed journals, exactly-once finish, immutable raw publication before sidecar visibility and explicit generation/owner-scoped recovery.
- No production Record/Play/Stop behavior, source acquisition, device use, per-track UI or playback implementation. Approved hands lifecycle/UI belongs to slice 2. Max remains active-time; the later lifecycle supplies its timer/checkpoint cadence.

## Targeted evidence

The recorder owner suite passes **33/33**, including actual isolated browser/library/settings regressions and new format/reader/writer/recovery tests. Child processes exercise abrupt exit and publication interruptions. Torn/checksum tails, global prefix, duplicate finish/recovery, owner/PID/generation conflicts, foreign locks/hardlinks, immutable hash conflicts, short writes, simulated ENOSPC and checkpoint/finish races are covered.

Synthetic measurements: one 255-hand event encodes to 952754 bytes; a 1000-Hz movement fixture drained every 100 observations peaks at 100 queued records and 54904 reserved encoded bytes. Limits refuse rather than coalesce. No physical input cadence, callback overhead or real disk-full/power-loss guarantee is implied.

Requested CI job steps were run locally, not the full root suite:

- Public-build: 54 shared prerequisite/browser checks, 31 recorder checks at the initial job-step run (subsequently 33/33 after the final storage hardening), and 16 public build/closure/leak fixtures passed.
- Embedded boundaries: check:types passed; 11 owner packages / four builds / ten test scripts passed (503 passed, four skipped at that snapshot). Six boundary-fixture files ran: 20/22 passed, two failed.

## Known failures and limits

The two local boundary failures are unchanged main test files:

- `embedded-workflows.fixture.ts:27`: UI Kit icon job returned `failed` / exit code 1, rather than `done`.
- `native-build.fixture.ts:100`: real synthetic native builds reached browser/API checks, then `current.providerSchemas.find` failed because providerSchemas was undefined.

No weakening or unrelated core/fixture change is bundled. A clean-main reproduction was not run, so these failures are not asserted to be independently reproduced base failures. The coordinator receives their exact local diagnostics. Real CEF/default typing, hardware cadence/ownership/release, sole-tracker capture and future playback integration remain separate acceptance. Requests R1-R3 in design.md need the contract owner's corresponding documentation alignment; no sibling reader may be implemented in PR 179.
