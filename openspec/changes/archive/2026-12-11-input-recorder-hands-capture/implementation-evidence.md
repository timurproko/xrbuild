# Implementation evidence

## Delivered

- Published scoped `inputCaptureTargetsV1` metadata joins exact managed/Hands epochs and enabled input policy to raw sources and explicit synchronized clock mappings. Discovery starts no acquisition or storage. Managed provenance includes the resolved native provider version.
- Hands Pause is owner/session-authenticated. Both Pause edges publish synchronously, including fast Pause/Resume between polls. Inspection found the old managed Pause sender only slept after sending: it now waits for the matching native `kPause` acknowledgement, serializes controls and rejects retired-run replies. An uncertain ACK retires capture at the command frontier rather than inventing subsequent active time.
- Plugin-owned `hands-capture.mjs` rechecks eligibility, reserves shared activity, observes raw hands after fresh sequence/time fences and uses the existing writer/sole reader. Original source/wire sequences, complete hand evidence, signed zero, clocks and provider version survive; unavailable arrival time remains null. Pause excludes data/time, Resume installs a clock segment, and interval history is capped at 128 with explicit failure rather than unbounded memory.
- Backend deadline enforces the pinned active-time Max without frames/UI. A 500 ms lateness allowance and 250 ms advancing-watermark checkpoint cadence bound ordinary buffering; source loss, lateness, overflow, uncertain clocks and storage failures are explicit. Manual/max/target/owner causes converge on one take/finalization. Active-file guards apply before attempting an edit; release requires verified journal-handle cleanup. Unknown construction/close failures retain the activity lock.
- Existing generation-owned header/drawer integration provides Record, Recording/Saving, the red current/max strip without In/Out, committed selection and Input recorder naming. Play/Stop stay unavailable; IDs/config/sidecars remain unchanged. Closed-session backoff was preserved, not weakened for faster progress polling.

## Targeted verification

All use synthetic input and isolated disposable homes. No tracker/device, persistent panel or port 5192 was used.

| Check | Result |
| --- | --- |
| `corepack pnpm check:types` | Passed |
| Capture Pause/target/raw-publication/recorded-activity/Hands-lifecycle tests plus hands capture service | 84 passed, 0 skipped |
| Published plugin API tests and panel-extension owner-boundary tests | Passed |
| Requested browser-launch, prerequisite/setup, run-header/contribution, closed-session/design and app-header fixtures | 65 passed, 0 skipped |
| Recorder owner tests with public plugin API and Chrome | 57 passed, 0 skipped; actual panel library/config/range regressions plus synthetic published-host capture/browser/server/storage |
| Public build and real component installation/pin fixtures | 17 passed, 0 skipped |
| `pnpm test:embedded --workspace=<isolated task home>` with browser scoped to this owner step | Passed; expected platform/native skips retained |
| Post-boundary native-build/workflow/service/package/provider-settings/cache fixtures, browser unset | 22 passed, 0 skipped with short task output root |
| Pinned strict OpenSpec validation | Passed |

Capture browser coverage includes a frozen Pause counter, changed settings applying only to the next take, hidden drawer Max, Saving, exactly-once selection, stale take/header refusal, active-file protection, disabled Play and narrow light/dark styling. Fake-clock service coverage includes Pause for 60 seconds, quiet Max, mapped first-loss prefixes, source/clock retirement, bounded Pause history and unsafe-cleanup retention. Full local root suite was not run.

The first post-boundary run used a long task output path: 21 passed and UI Kit icon preparation failed. A diagnostic exposed Windows spawning the deeply nested esbuild executable as `ENOENT`; the same preparation succeeds with a shorter root. Rerunning the identical six fixture files with `XRB_TEST_ROOT=.../recorder-capture/hb` passed all 22. No test/assertion was weakened and no unrelated path-handling change was bundled.

## Explicit limits and follow-up

- The passive observation API supplies an accepted sequence fence, not a requested native drain barrier. Normal saves therefore retain **incomplete integrity**, with explicit `user-prefix`, `maximum-prefix` or target-prefix reasons and an existing warning notification. They are finalized reader-verified v3 prefixes, not a lossless native-stop-boundary claim. Native final-barrier support is follow-up work.
- Mouse/keyboard/controllers/replay are not implemented. Apps with any unsupported enabled input remain unavailable; Hands never records camera/panel/drawer interactions. Playback must consume the existing single `input-recording-reader` export.
- Storage allows 16 tracks; this adapter also respects the raw capability's eight-handle bound. Checkpoint timing is nominal, not a hard guarantee against event-loop/disk stalls or power loss. Five-second retirement is an attempt bound; ongoing/unverified I/O retains the reservation, rather than falsely reporting safe reuse.
- Native control tests use fake sockets/owners and existing native build fixtures; synthetic browser capability injection is test-local, not a production route. Physical tracker/cadence/final drain/reacquisition and genuine managed-app acceptance remain unverified and require explicit device permission. No new product decision was needed.

## Combined blocking-review fix

Both independent-review reproductions were confirmed with failing regression tests on finalized head `bf19a7e6` before changing production code. The fixes preserve the finalized change and its generated acceptance manifest.

- Deferred saved selection now uses the existing selection-update path, including when a rename is cancelled after target-stop saving. The browser regression verifies the highlighted row, aria-pressed identity, transport duration/range, actual range persistence and named Delete all target the newly saved clip; the old clip remains unchanged.
- Hands Pause/Resume controls serialize. A lost applied reply is reconciled against authenticated same-session state without replaying the write; ordinary status/heartbeat also synchronize the actual view freeze. Read/control fences reject stale status/heartbeat results and late reconciliation cannot mutate a replacement session. Unverified or unapplied outcomes retire through the owned Stop path instead of retaining a divergent consumer.
- Eight new lifecycle cases cover both lost applied edges, status/heartbeat synchronization, stale status and stale heartbeat protection, unverifiable state, unapplied controls, serialized writes and retired-session reconciliation. The original freeze/pause contract assertion is preserved, alongside dynamic view-freeze checks.
- Fix-round checks: strict types passed; combined backend/API tests 124 passed with no skips; requested prerequisite/browser tests 65 passed; recorder owner tests 57 passed; public build/component installation tests 17 passed; embedded boundaries passed with expected optional/native skips; post-boundary native/workflow/service/package/provider/cache fixtures 22 passed with browser unset and a short task root. No full root suite, tracker/device or persistent panel was used; port 5192 stayed untouched.
