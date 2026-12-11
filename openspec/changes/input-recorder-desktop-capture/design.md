# Design

## Context

See proposal.md for motivation. Baseline is `81359027def9a68f53f029bd0a21228b1b4b3802`, including hands capture, typed storage, generic replay foundation and managed authority. The permanent revision-4 contract is binding; file codecs and normalized replay codecs are distinct boundaries, not interchangeable schemas.

### Observed Desktop input path

1. `native/host/src/presenter.cpp:63–79` handles key down/up/character messages and mouse move/left down/up. There is no wheel, right/middle/extra-button or mouse capture/focus observation callback here.
2. `native/host/src/main.cpp:438–464` scales window coordinates to app page pixels, applies enabled-kind policy, consumes the debug shortcut and forwards keys (with a shell Escape exception). Tapping before these gates would record input not delivered to the app.
3. `native/host/src/cef_client.h:234–263` calls `SendMouseMoveEvent`, `SendMouseClickEvent` and `SendKeyEvent`. These submit to the browser; they do not prove document delivery, text editing, composition or default actions.
4. `packages/runtime/src/index.ts:792` binds canvas mouse interaction only. It is not a general document keyboard/edit observer. The downstream interactor omits typing and may include hand-emulated pointers, so it cannot be the capture source.
5. `packages/control-panel/src/capture-targets.ts` joins running targets to raw **hand** sources only. `hands-capture.mjs` therefore rejects every enabled non-hand kind. No digital observation capability exists.
6. `native/host/src/recorded_input_authority.h` and `packages/control-panel/src/managed-recorded-input.ts` provide authority machinery, but no production caller constructs/assigns that managed authority. Existing lifecycle callbacks alone do not create an authenticated capture publication lane.
7. `packages/control-panel/src/host-runner.ts:712` treats the native Pause-channel result as known. This is not actual document-applied evidence. The stronger standalone Hands ACK protocol must not be assumed to cover Desktop.

### Blocking prerequisite — stop at this plan

There is **no currently observable delivered mouse/keyboard/text source** satisfying the requested fidelity. Do not implement this slice against native-send intent or fake fixture ACKs. Before implementation, the coordinator must supply a delivered-input seam or explicitly approve a revised prerequisite scope. The required seam must provide:

- actual current managed app/document identity, run/document/source epochs and resolved enabled-kind policy, fenced on navigation, renderer/run loss and child transitions;
- post-policy app-delivered absolute movement, all supported buttons and wheel, pointer identity/state/modifiers, original viewport/scale/mapping generation, focus/lost-capture/cancel boundaries; relative/pointer-lock modes are explicitly unsupported;
- physical code/key/location/repeat/modifiers plus correlated delivered character/edit/composition/paste transactions, committed text, cancellation and exactly one authoritative route per transaction; no independent clipboard reads or field snapshots;
- bounded nonblocking publication with reserved control capacity, source sequences distinct from mixed channel sequence, original clock stages, monotonic mapping/uncertainty, source liveness and finite failure/overflow rules;
- consumer-applied Pause/Resume identity and serialized monotonic frontier, uncertainty at intent, reconciliation fences and final accepted sequence evidence. Native enqueue/HTTP success alone is insufficient.

This is a dependency inventory, not authorization to build the separate native replay lane or a browser-platform recorder here. The exact wire/API registration must be reviewed when that seam exists; the plugin cannot grant itself access through a private runtime import.

## Goals / Non-Goals

**Goals:** extend the existing capture lifecycle, never fork it; capture every enabled supported input kind with app-only provenance; retain honest empty digital tracks, bounded text and explicit incomplete integrity; leave acquisition and app behavior unchanged.

**Non-Goals:** playback or typing injection, browser-platform capture, cross-source acceptance, controller/head input, app-state rewind, OS hooks/window activation/global state polling, new kind selection UI, field suppression/consent, private workspace changes or device starts.

## Decisions

### One lifecycle, per-kind source adapters

After the prerequisite is supplied, refactor `hands-capture.mjs` narrowly into shared take/clock/finish mechanics with hand and delivered-digital adapters; retain its existing export/callers where practical. Do not create a second timer, reservation, writer, recovery path or file reader. Bind via additive published owner-scoped plugin capabilities with exact optional support declarations and update surface inventory/types/tests together.

Freeze the enabled-kind inventory at start. Hands still requires fresh mapped raw publications; idle digital producers qualify through live document-bound registration, not a recent key/move. Mouse/keyboard-only apps require no tracker. Identity/policy/mode changes end the take, never mutate its inventory silently. Exclude panel/drawer/orbit, disabled inputs, shell shortcuts, derived pointers, replay and inputs outside the focused app. Focus loss stores observed boundaries then leaves ordinary gap time; never add a focus-resume mode.

### Existing v3 representation and bounded shared ordering

Use `app-mouse-v1` and `app-keyboard-v1`, separate per-kind track journals and separate final track event arrays within the **same** UUID JSON; do not introduce a per-kind clip/container. Keep physical source sequence, transaction identity, clocks/uncertainty and source/track epochs distinct. Initial state is unknown unless the app-scoped producer proves it; never infer neutral from an empty queue. Emit bounded checkpoints and observed focus/cancel/composition state without fabricated releases.

All adapters map into the one take's half-open active intervals. Use writer `(offsetMs, ingressOrdinal)` merge with one capture ordinal and the existing 500-ms lateness allowance/watermark; preserve original times rather than substituting arrival. Equal-time ties are deterministic, not a physical simultaneity claim. Unsupported/unknown mapping fails honestly; resumed segments exclude held/uncertain events and never backfill them.

Reuse `capture-writer.mjs`, `capture-publish.mjs`, `capture-recovery.mjs` and the sole `input-reader.mjs`. Preserve 16 tracks, 256 queued records / 8 MiB, 512 MiB raw, 600000 aggregate records and 16384 indexes. File-schema ceilings are mouse 16 KiB, keyboard 128 KiB with text 64 KiB, state 256 items; the delivered source must advertise measured limits no higher than its actual seam. Reject rather than truncate text/releases. Normalized replay has different smaller payload budgets; do not claim capture-schema validity proves later replay compatibility. No schema expansion is authorized here.

### One Pause frontier, deadline and durable prefix

Reuse independent backend active-time Max, checkpoint cadence (250 ms behind the 500-ms watermark), exactly-once finish promise and cleanup-before-activity-release. During either uncertain Pause edge, close the active interval immediately, freeze Max, exclude all affected input and require current session/document/command/revision application proof. The five-second wall allowance remains independent of active time. Confirmation rebases from the confirmed frontier, without backfill. Already admitted events **at or beyond** the closed frontier force the existing verified-prefix fallback; all comparisons remain half-open.

No new final-barrier completeness claim: without a verified drain from every source, normal saves remain `complete:false` with explicit reason/endMs and a standard existing warning. Crash recovery uses the same checksum/schema-verified **global contiguous** prefix; an idle track is valid, not a missing release. Zero verified duration publishes no clip. Journal locks and unknown cleanup stay reserved rather than being reclaimed automatically.

### Existing UI only — coordinator resolution required

`browser.mjs` currently has flat name/time-range rows and a single `.recorder-track` range strip, not per-kind track rows. C8 and the current `Flat single-selection Recordings console` requirement forbid added details/chips/choosers. The request to **show per-track presence** therefore has no already-existing visible per-kind surface to bind today.

Do not invent one. Before implementing outcome 3, the coordinator must identify the approved existing component/surface or confirm that existing state/accessibility descriptions meet the request. If visible per-kind content requires a contract exception, revise this plan/spec delta with that approval first. No UI exception is assumed by these artifacts. Keep the saved-row/aria-pressed/transport/range/Delete identity fix intact, including save-during-rename/cancel.

### Explicit privacy documentation, no capture filter

Update the recorder README and applicable public input documentation on implementation: typed text, including secure/editable fields, is recorded in immutable clips and recoverable partials under `<resolved integration home>/recordings/`. Clips may contain what the user typed. This is intentionally local non-production test data, not a secret detector. Add no consent gate or hidden exclusion. Never emit text in errors/logs/telemetry, app packages or source exports. Fixtures contain only made-up synthetic text.

## Validation plan

Synthetic only; no tracker/device and no persistent panel. Extend existing targeted fixtures rather than copy a private clock/reader oracle:

- Existing hands capture service plus delivered digital adapter fixtures: mouse/button/wheel, key/location/repeat/modifiers, surrogate/non-ASCII text, edits/paste/composition correlation, secure/editable synthetic fields, derived/replay/shell/out-of-focus exclusions.
- Real lifecycle integration: lost Pause **and** Resume replies with held reconciliation, wrong/stale document/command ACKs, full five-second expiry, no time/input/backfill during uncertainty; offsets one tick before, **equal** and after the closed frontier, including already admitted future events.
- Shared clock: simultaneous hands/mouse/keyboard with delayed arrivals and deterministic equal-time ordering, idle keyboard/mouse empty tracks, focus gaps, sixty-second Pause, Max without input or visible drawer, endpoint equality and concurrent stop causes.
- Real writer/sole reader/recovery: partial checkpoint/crash, torn text/digital tail, global contiguous prefix across tracks including an idle one, bounds/overflow, explicit incomplete reason and one UUID/row; cleanup ownership on failure.
- Existing browser fixture: Record eligibility for enabled kinds, live/save/idle transport, approved track presence and saved selection during rename/cancel; narrow light/dark without new controls or view changes.
- After code changes: `corepack pnpm check:types`; focused plugin API/capture-target/host lifecycle/recorder writer-reader-recovery/browser tests; relevant public-build and embedded-boundary fixture commands. Report native skips honestly; no full root suite. Native document delivery requires its actual prerequisite fixture, not just inert conformance success.

This planning-only publication runs pinned spec/body validation, whitespace and name checks. It does not certify delivered capture. Disposable fixtures, when later run, use isolated task output and ephemeral ports; reserved development ports are untouched.

## Risks / Trade-offs

- [No delivered-input seam] → stop now; coordinator supplies/reassigns the prerequisite instead of recording enqueue intent.
- [Native character messages miss edits/composition or duplicate text] → require correlated authoritative transactions before keyboard availability; physical keys alone do not qualify.
- [Pause-channel receipt differs from document state] → require applied consumer evidence; hold/retire uncertain intervals exactly as the hands regressions establish.
- [Track presence request conflicts with settled flat UI] → coordinator resolves the exact existing surface before UI work; no hidden contract rewrite.
- [High-rate input starves cancellation or disk] → finite source and writer budgets, reserved controls and honest verified-prefix failure.
- [Capture file and normalized replay schema differ] → keep ownership boundaries explicit; playback mapping is separate, never a second file reader.
- [Typed test data leaks] → explicit local-data warning, synthetic fixtures and no payload logging/packaging/export.

## Migration Plan

No implementation or migration occurs in this planning PR. Once prerequisites and plan are approved, deliver the outcomes in order with targeted regressions. Retain `hand-recorder` ID/config, version-one seconds sidecars and all existing v1/v2 readers/files. Rollback disables new source admission without changing old clips or hands acquisition. Do not advertise new capture until actual delivered-source fixtures pass; no production replay target is added.
