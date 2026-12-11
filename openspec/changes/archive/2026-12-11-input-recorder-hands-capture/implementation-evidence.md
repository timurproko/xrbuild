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

## Consumer-applied Pause frontier correction

The second review correctly found that eventual status reconciliation did not protect the interval before that read returned. This correction replaces server-write authority with an explicit same-session consumer-application boundary:

- `/pause` binds a command ID and prior revision, publishes `pauseKnown:false` at the serialized frontier and does not claim that the requested value has reached the viewport. The actual view-freeze hook must run before `/pause-applied` can confirm that exact session/command/revision. Stale controls, ACKs and retired consumers cannot confirm a newer operation. Duplicate confirmation does not rebase time.
- While unverified, the recorder holds active time/Max, excludes publications captured in that interval and rebases only at confirmed application. It never counts the held interval retrospectively. Normal confirmed Pause/Resume preserves the take. An independent five-second wall deadline ends an unconfirmed take with `pause-unverified` integrity and retires the unconfirmed Hands session; zero verified duration produces no clip. Already-admitted future input falls back to a clipped verified prefix.
- Both held lost-response edges are exercised through the real authenticated Hands HTTP service, real raw broker, published capture metadata and actual selected recorder extension/writer via its normal extension host. The owning core tests do not import private recorder implementation files. They advance the injected clock by 1000 ms while reconciliation is held and assert no active time is added before or after release. Recorder-owned tests also prove the held publications are absent from stored events.
- Additional regressions cover command/ACK revision and owner fences, healthy-owner confirmation timeout, expired ACKs before timer processing, late ACK replies after replacement, lost ACK replies, missing viewport application hooks, safe partial deadlines and zero/future-prefix bounds. Prior selection and eventual-reconciliation regressions remain intact.
- Final targeted verification: strict types passed; backend/API/authority/lifecycle/boundary tests 222 passed with 3 expected native skips (225 total); prerequisite/browser suite 67 passed; recorder owner suite 62 passed; public build/component-install suite 17 passed; embedded boundaries passed with expected optional/native skips; post-boundary native/workflow/service/package/provider/cache fixtures 22 passed. One initial unrelated Design status-colour assertion failed; its unchanged isolated rerun and full suite rerun passed. No assertion, dependency pin or timeout was weakened, no full root suite ran, and no tracker/device or persistent panel was started.

## Exclusive-frontier equality correction

- The only functional production change is `lastOffset > frontier` to `lastOffset >= frontier`. The already-admitted fallback now excludes the closed interval's endpoint, matching lookup/admission and final writer trimming; it still seals one `pause-unverified` verified prefix.
- Six regressions cover offsets 4, 5 and 6 against frontier 5 in both the recorder-owned writer/reader fixture and the real authenticated Hands HTTP/selected-extension fixture. Both equality cases failed before the fix while all four neighbouring cases passed. Tests assert automatic sealing before manual Stop, stored event exclusion, preserved before-frontier input, no backfill or revival after confirmation, and exactly one saved take.
- The ordinary held-Resume continuation fixture now places its pre-control observation one tick before the control rather than exactly at the exclusive endpoint. Its existing held-clock/continuation assertions are unchanged; dedicated equality tests now require the boundary observation to seal a prefix.
- Comparison audit: active interval start/Resume remains inclusive; `offset()` excludes the closed end, publication/uncertainty upper bounds and save/Max reject equality, and the writer removes events at or beyond the sealed end. Resume source watermarks exclude already-seen sequences. Both session sweeper and direct application-ACK expiry reject the five-second endpoint; revision/fence equality is identity/idempotency, not time membership. No other comparison or protocol change was needed.
- Critical checks passed: strict types; 228 backend/API tests plus 3 expected native skips (231 total); 67 prerequisite/browser tests; 65 recorder owner tests; 17 public-build/component tests; embedded boundaries; 22 post-boundary fixtures. The unchanged Design colour assertion needed an isolated/full rerun, both passed. No test assertion, dependency pin or timeout was weakened; no device or persistent panel ran.
