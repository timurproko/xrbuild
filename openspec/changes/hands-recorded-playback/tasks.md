# Tasks

Plan for the former PR 179 groups 3/4, based on merged PRs 179/181. Four groups map one-to-one and in order to the PR outcomes. Checked tasks record pushed implementation evidence; unchecked tasks remain pending. The coordinator authorizes implementation after publication and confirms 181 merged; stop for a new product decision rather than changing revision-4 C1–C9/H1–H5 silently.

## 1. Published current-processing hand adapter and state seams

- [x] 1.1 Publish browser-safe hand replay/reset/input-clock bindings through runtime and plugin API, with additive pins and declared dependencies; API surface/browser graph and module-boundaries tests reject private/sibling loading and testing helpers in production.
- [x] 1.2 Add bounded negotiated ordered checkpoint/focus/cancel/clock-segment state records on the common credit/ACK frontier without weakening action-origin checks; API/broker fixtures cover metadata between equal-time publications, missing support, preserved sequences/provenance and no fabricated input/action.
- [x] 1.3 Bind current HandFrameIngress profile/correction/geometry/filter/sample/support/mesh clocks with a separate wall clock for CPU/transport/dispatch safety; new recorded-hand-source tests plus hand-correction-ingress/hand-mesh-page compare Off/pre-filter/owns-smoothing, geometry once, empty/255-hand/tied observations and retired fits.
- [x] 1.4 Implement accepted causal one-second hand warm-up with 2,000-observation/five-wall-second bounds and suppressed historical actions/drawing/mesh; focused runtime tests cover before-In prefix, paused preview, gap/before-first-sample, overflow and no full-history/app-state claim.
- [x] 1.5 Implement shared per-hand/per-target contact barriers through actual interaction geometry and the existing contact-rearm-after-discontinuity oracle; tests cover initial open-finger volume, penetrating/modal poke, visible exit/front-side retraction then later re-entry, hidden/repeated/stale evidence, return-to-live and reused IDs; document current versus legacy hand semantics.

## 2. Authenticated Hands consumer with retained acquisition

- [x] 2.1 Register only the exact running standalone Hands session/page after support acknowledgement and expose only hands-kind eligibility; new hands-recorded-input tests cover idle, wrong/retired owner, unsupported document and managed-owned refusal without starting a device.
- [x] 2.2 Bind serialized adoption/consumption/control/reset/release through existing authenticated session authority independently of rendering; tests cover paused renderer, five-second wall deadlines, wrong/late ACKs, duplicate target Pause and missing/stale consumer/timeline epochs.
- [x] 2.3 Separate producer/control health from viewport progress; retain the same worker/lease/socket/clock/heartbeat and bounded muted drain/ACK with no ingress/interaction/mesh observations; focused session fixtures pass beyond ten seconds and through genuine source/owner retirement without replay-triggered acquisition restart.
- [x] 2.4 Implement release/post-Resume sequence and mapped capture-time watermarks, pending discard and current 250-ms freshness/uncertainty/future checks; tests keep missing input Waiting/Stalled, reject even recently muted packets and preserve Pause until new post-Resume capture/resync evidence.
- [x] 2.5 Preserve current preset/correction/filter/mesh/view and geometry-versus-appearance reset rules across controls; Hands lifecycle tests and updated Hands/provider/correction docs distinguish drawer Stop from actual Hands Stop and optional mesh failure from input consumption.

## 3. Sole-reader normalization and bounded backend scheduler

- [x] 3.1 Consume the selected recorder component's input-recording-reader export and openRecording(file) result without another parser/index; new embedded playback fixtures exercise actual reader v2/v3 preflight/hash, explicit legacy normalization and metadata seconds versus contract milliseconds.
- [x] 3.2 Map full hand publications/source/track epochs/original clocks and state-only records explicitly to negotiated normalized envelopes; fixtures preserve clip/track order, segmented/unknown timing, signed zero, empty hands and finalized complete:false integrity, and refuse journals or any supported mode/state/budget lacking a lossless bridge before adoption.
- [x] 3.3 Implement shared-state/credit-paced backend scheduling with one global pending event and bounded read-ahead, admitted merge ties and known empty tails; tests cover no overtaking/drop/catch-up, metadata ordering, Buffering, uncertain ACK reconciliation and control independent of drawer/render visibility.
- [x] 3.4 Serialize iterator cancellation/return before checkpoint lookup, replacement seek/range iteration or reader close; real-reader integration tests cover drag supersession, reconstruction failure/timeouts, mutation/read errors, Out/Stop/selection/owner loss and no leaked pinned handles.
- [x] 3.5 Wire common activity reservation and RecordingLibrary active/revision guards through scheduler cleanup; tests cover capture/playback conflict, extension disable/restart, active edit/delete refusal and failed cleanup remaining busy; document memory/normalizer/support boundaries without claiming native digital delivery.

## 4. Existing transport integration and documentation repair

- [x] 4.1 Bind existing Play/Stop/position/In/Out and singular selection to backend ACKed state; embedded/browser tests cover selection release without auto-Play, Stop retaining position, Play at Out restarting In, preserved target Pause and stale response/revision fencing.
- [x] 4.2 Keep the same flat rows/strip and settled Input recorder naming/technical hand-recorder identity, no chooser/player/speed/loop or Play/Stop tooltip; isolated actual-plugin/Hands browser fixtures cover light/dark/narrow layouts, held range drafts, closed drawer/backend continuity and exclusion of orbit/panel/settings input.
- [ ] 4.3 Fix openspec/changes/archive/2026-12-11-hand-recorder-playback-hands/design.md:7 to ../../../../docs/recorded-input-contract.md without changing historical acceptance metadata; add path-resolution coverage and reconcile delivered-state documentation across recorded-input/Hands/session/correction/recorder references.
- [x] 4.4 Run changed focused tests and local CI public-build/embedded-boundaries steps with explicit isolated roots, plus published-entry/module-boundary checks; report exact head, optional skips/TODOs, bounded reader/queue evidence and actual target versus synthetic coverage without waiting on CI.

Task 4.3 is delivery-blocked: the shared final body check counts the archived PR 179 design edit as a second
OpenSpec change (`draft-delivery-change-count`). Its one-line repair and path-resolution regression passed
locally but are preserved in the task worktree's ignored `.artifacts/archive-link-repair.patch`, not shipped or
claimed complete. No guard exemption, readiness change or unauthorized scope split is used; the final outcome
stays unchecked pending a workflow-compatible disposition of that approved documentation repair.

## Workflow follow-up

- Physical hand acceptance uses only the person's sole working tracker and the first real clip created by capture; until capture lifecycle produces it, tests are synthetic and no driver/camera/gesture/mesh quality claim is made. Optional processor choice remains a non-blocking acceptance detail.
- Native managed mouse/keyboard/text delivery, capture lifecycle/Record UI/active-Max timer and browser/unmanaged/package/controller adapters remain their separate owners' work. A supported kind lacking a lossless normalizer is refused, never silently dropped or mapped by guesswork.
- Any need to change product scope, storage grammar, C1–C9/H1–H5 meaning or actual typing semantics goes back to the coordinator. This plan adds no second reader or duplicate conformance oracle.
