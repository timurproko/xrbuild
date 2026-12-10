# Design

## Context

See proposal.md for motivation and the capture-only boundary of this PR. The approved end state is an embedded recorder plugin, not a recorder service implemented inside the panel or runtime.

Approved UX reference: [portable drawer and Record button states](reference/recorder-proposal.html), with [settled decisions and provenance](reference/README.md). All mock sample data and operations are synthetic; where the mock differs, specification text and the eleven settled decisions win, including this plan's capture-first three-PR split.

Observed code, not assumed capabilities:

- `ui/app-run-header.js`, `ui/index.html` and `ui/hands.html` construct Run/Pause/status directly. `ui/console.js` enumerates three fixed tabs and status-bar items. Neither has a plugin registration slot.
- `plugin-manager.ts`, `extension-catalog.ts`, `component-resolver.ts`, `plugin-service.ts` and `managed-tools.ts` already provide selected-owner discovery, contained exports, config and specific service factories. An arbitrary manifest export does not activate a general panel service/browser contribution.
- Native app `sink.hands` encodes and publishes HANDS; headless `session::Frames` retains only the newest packet. `hands-session.js` subscribers run after transport admission and are skipped while paused: they cannot implement full native capture.
- Runtime constructs a private `HandFrameIngress` and feeds `channel.onHands` directly into it. Neither managed-app recorded-source admission/ACK nor a recorded-input virtual clock exists. Existing profile ACK and renderer Pause are not those contracts.
- Standard numeric plugin config already exists. The recorder needs no custom Settings page. The server-selected `workspace` is the authoritative integration home, distinct from a separately selected project root and from optional model-runtime home resolution.
- PR 175 was inspected as open/draft with outcome 8 incomplete. Its v1 plugin API publishes catalog/config/hand/mesh helpers but no generic panel lifecycle, browser entry, header/tab slots or raw/source capabilities.

## Goals / Non-Goals

**Goals:** preserve provider data and existing acquisition ownership, make real capture/library visible early, use only published cross-package interfaces, and leave an explicit safe seam for later input replacement.

**Non-Goals:** working replay in this PR; changing hardware provider ABI or HANDS layout; unlocking managed-run presets; camera/media capture or inference replay; legacy import/migration; a separate viewport/player, layer chooser, A/B or analysis; publishing user motion or including it in app packages.

## Decisions

### 1. Three PRs with visible increments, not a large invisible foundation

| PR / ordered outcome | Delivered result and live review |
| --- | --- |
| **1.1 — this PR** | Neutral selected-owner extension host plus browser/run-control/console slots; exercise mounting and cleanup with inert test contributions. No recorder-specific branches in core. |
| **1.2 — this PR** | Embedded plugin manifest, normal Max clip duration settings and real JSON library. On the existing panel, open Recordings from the status bar; inspect empty/list/selection, edit names, change range and confirm deletion. Record and Play remain honestly unavailable until their capabilities exist. |
| **1.3 — this PR** | Native app and Hands raw-publication observation before coalescing; publish fresh-source availability through the API. Native and service tests compare publication counts independently of render rate/Pause. |
| **1.4 — this PR** | Explicit Record now produces durable JSON, live red transport/time, manual/limit/target-stop save and selected new item. Review on Hands first, then an already running managed Hand app. Play remains disabled with capability guidance. |
| **2 — separate PR/change** | Neutral source-gate/clock contract and Hands adapter, plus plugin reader/scheduler. Play the selected range into the existing Hands view using its current processing; Pause/seek/Stop/end are real and acknowledged. |
| **3 — separate PR/change** | Managed host/runtime admission, transport and consumer ACK; plugin adds this advertised target. Prove playback in the already running app, navigation/child fences and fresh realtime return. |

Each outcome includes its focused tests; it is committed/published before the next outcome. Each later PR receives its own draft plan and specification deltas. Splitting playback by consumer makes the highest-risk app admission independently reviewable; delaying all UI until both gates exist would prevent useful early steering. No synthetic data or test mount masquerades as a working product capability.

### 2. Wait for PR 175 instead of stacking on unfinished API work

Publish this plan on the existing default-branch-lineage task branch. Begin implementation only after plan approval **and** PR 175's merge. Adopt its merged published interfaces through a reviewed normal branch update before implementation, resolving real overlaps without copying its source or rewriting a finalized delivery. No refactor-branch stack, duplicate API package or temporary internal-path imports. Merge order: 175 → PR 1 → PR 2 → PR 3. No maintainer decision about stacking is needed for this conservative choice.

### 3. Explicit owner-selected extension lifecycle

Extend the existing contained `exports` mechanism with a recognized `panel-extension` export and `createPanelExtension(context)` dispatch. Activate each selected enabled owner once per panel/home, not per drawer opening; reject duplicate contribution IDs, owner conflicts and unsupported versions. The service returns a contained browser entry and owned route handlers, status subscription and bounded disposal. Metadata discovery remains passive; service activation never starts hardware or capture.

The published context supplies resolved integration home, selected plugin/config, cancellation, same-origin scoped routes/events and declared capabilities. Avoid a new path-guessing registry. Browser contributions receive only their owned mount elements, scoped requests/events and reviewed shared UI helpers. Core retains focus, resize, ordering and menu behavior. Do not copy the prototype's local helper adapter or query/mutate arbitrary core DOM.

Disable/reload/shutdown retires new commands first, fences subscriptions, finalizes accepted capture data within a finite cleanup allowance, then disposes routes/UI. A plugin cannot block acquisition callbacks or panel shutdown indefinitely. In-place replacement must use the existing busy/identity/restart rules; it is not permission to unload changed transitive code unsafely. Closing the recorder drawer never ends capture; losing the actual Hands owner still retires that target under existing rules and therefore auto-saves.

### 4. Published capability map and boundaries

Names below are proposed contract names to pin in implementation tests, not claims that they already exist.

| Missing point | Published contract | Core responsibility | Plugin responsibility / delivery |
| --- | --- | --- | --- |
| Generic activation | `panelExtensionV1` in the Node API and browser-safe `@xr-build/plugin-api/browser` entry | Selected factory dispatch, checked asset route, version negotiation, scoped context and disposal | Server/browser contributions; PR 1 |
| Top-bar control | `runControlsV1` registration through that browser host | Stable after-Pause mount on Apps, Hands and shared active-app headers; run identity/state and status priority | Dot/button, pressed/disabled state, Recording/Saving status; PR 1 |
| Console tab | `consoleTabsV1` registration through that browser host | Owner-qualified tab, status opener, actions/fixed-strip/body mounts, tab lifecycle/order/focus and existing resize limits | Recordings toolbar, list, rename/delete, transport/readout; PR 1 |
| Raw publications | `rawHandPublicationsV1` service capability via the Node API context | Actual run/session identity, validated immutable observations, clocks, bounded subscription, freshness/retirement/overflow | Observe existing acquisition and stream accepted data to disk; PR 1 |
| Recorded source for Hands | `recordedHandInputV1` target discovery/adopt/send/seek/release contract | Source exclusion, target adoption ACK, ordered credits, virtual-clock coordination and reset before shared ingress | File validation, range iteration and pacing; PR 2 |
| Recorded source for managed apps | Same versioned source contract, separately advertised target support | Host/runtime consumer handshake, run/document/child epochs, transport and freshness/mesh fences | Reuse scheduler with acknowledged managed target; PR 3 |

All access from the embedded plugin to core uses `@xr-build/plugin-api` or its published browser entry/context. Node built-ins and plugin-local imports remain ordinary dependencies. Core cross-package imports use only published entries, including any runtime core/testing entries needed by adapters. Native changes stay in generic core publication/transport and keep the provider C ABI unchanged. Extend the pinned API surface and package with an additive minor version, preserving v1 callers and independently negotiating capability version 1. The browser entry must have no Node-only transitive dependency. Do not publish a replay capability until its consumer adapter and tests exist.

Expose shared icons, run controls, confirmation and the actual Apps `mountNameEditor` through reviewed browser host helpers, rather than importing a panel implementation URL or core filesystem path. The core status compositor gives target stop/error priority; recorder status applies to its bound active target and Saving can remain visible during finalization without concealing failure.

### 5. Raw publication bridge, not renderer sampling

Add an opt-in, authenticated native-to-panel observation stream for each owned app host and headless worker. Copy validated borrowed publication bytes before callbacks return and before latest-wins replacement. Attach a dedicated increasing publication sequence, source owner/session/epoch, original capture/publication clocks and original native sequence/fields; never derive publication count from mixed channel message sequence numbers.

Use a bounded nonblocking native queue and asynchronous transport/writer. Observation status/retirement must bypass pose coalescing. A subscriber receives owned immutable values; it cannot mutate the live input. Native or service overflow fences capture and reports the missing-publication reason instead of silently claiming completeness. Invalid/sanitized publications become diagnostics/gaps, not relabelled raw samples. Ordinary live latest-wins transport and acquisition continue unchanged if the recorder is absent, slow or failed.

Record eligibility requires an actual fresh validated live publication in the current active session (including a genuine zero-hand frame), not just an app-running flag, channel URL or lifetime frame count. Use the existing 250-ms freshness policy for availability; retain real gaps during an active capture, then finalize at source retirement/target stop or the pinned deadline. Debug background and Hand-disabled/unmanaged targets do not qualify. Capture and playback are mutually exclusive. Recording observes a lease already owned elsewhere and never takes it over or opens a device.

### 6. Plugin-owned format, library and capture state

The plugin uses readable `kind: xrbuild-hand-session`, version 2 JSON with `frameSpace: panel-metres`, `processing: provider-published`, `globalAdjustmentsApplied: false`, axes, source/session/epoch and clock provenance. Store all native HANDS fields at round-trip precision, 21 joints/scores per hand, capabilities, empty observations and original clocks. `samples[].sequence` is a publication sequence distinct from original channel `frame.seq`. No captured profile or pipeline snapshot is playback authority; v2 need not contain either.

Storage is `<context.workspace>/recordings`, where workspace is the server-resolved integration home. Resolve once on the server: explicit workspace, otherwise `XRB_HOME`, otherwise the existing user-home `.xrbuild`. Never derive this from projects, product source, a username or the separate model-runtime resolver. The current dev panel therefore writes only into its isolated `workspace/recordings`, not the normal user's library or the snapshot's model-runtime home. No automatic copy-back.

Use stable UUID filenames: immutable raw `<id>.json`, revisioned `<id>.meta.json` for display name and non-destructive In/Out. Enumerate bounded metadata without reading every large clip into memory. UUID-only same-origin operations enforce contained regular single-link files, checked parents, bounded payloads and revision conflicts; do not offer arbitrary paths. Rename keeps raw file identity. Confirmed Delete targets the selected ID/revision; deleting an actively used file is refused until its operation finishes, and unrelated items remain unchanged. No raw frames in routine logs.

Capture state is backend-owned: Idle → Recording → Saving → Idle/new selection, or explicit failure with recoverable data. Commands are idempotent and bound to capture/session generations. One capture owns an exclusive home-scoped writer lease across clients/panels. A concurrent Record is refused; another tab can observe and explicitly finish the same capture without creating a second writer. Merely opening pages/settings creates no library/config file.

`maxClipDurationSeconds` is a standard number config: default 120, min 5, max 600, step 1; backend validation additionally requires an integer. The backend snapshots it at Record acceptance and uses a monotonic timer independent of render ticks, visibility and incoming frames. Later settings apply next take; existing busy-save rules may refuse an unsafe service refresh instead of destroying the take. At the deadline or target stop, unsubscribe/fence late publications, drain the accepted prefix and finalize once without confirmation. Manual Record-toggle finish follows the same path. A provider stall does not stop the duration clock.

The writer streams into recoverable `.partial` storage instead of retaining the clip in memory. Flush and validate before atomically publishing final raw JSON; create metadata and inventory visibility only when the committed clip is durable. Interrupted files remain identifiable and recoverable without silently promoting broken data or deleting it on discovery. Storage failures report their real reason and never claim Saved. Use bounded chunks/queues; provisional independent ceilings are 512 MiB encoded JSON and 600,000 observations, with an explicit earlier-stop reason. Measure representative/worst-size fixtures before fixing those constants and report coverage; normal configured two-hand clips must not be silently limited by retained v1's 16-MiB/10,000-sample caps.

### 7. Exact UI and intentionally partial playback

Match the ten approved drawer states and four Record states, using real shared controls. A flat row contains only name and `In – Out of total`; selection is singular even with modifiers. Right-click Rename opens the actual Apps editor with selected text, internal check/X, Enter/apply commit, Escape cancel, focus-leaving commit, trimmed text, blank-preserves-name and 100-character maximum. Delete dialog is exactly Delete recording?, the name as its muted description, Cancel / Delete. No disclosure, details, chips or per-row actions.

The existing drawer remains resizable with a 320-pixel default. Its tab toolbar precedes one fixed transport, followed by the scrolling list. Normal transport has Play/Stop, one position track with In/Out handles and time. During capture it ignores the selected file and shows the live take against its frozen maximum: red head and current/max, no In/Out, no available Play. Header has no timer. After durable save, select the new clip and restore the normal transport. All labels are capitalized; Recording is plain red; Saving has no dots/timer. Target lifecycle still governs real errors.

For this PR, range editing and persisted library operations work, but Play/Stop cannot claim replay and are disabled with capability-appropriate tooltip guidance. PR 2 enables Play only for an acknowledged eligible running Hands target; PR 3 extends that to managed apps. The mock's looping illustrative counter is not a requirement for automatic looping: playback ends at Out and returns to realtime.

### 8. Recorded-input roadmap and known safety work

PR 2 introduces a generic source gate immediately before shared correction/geometry/filter ingress, then binds it to the existing Hands view. The plugin schedules validated file samples over ordered credit-bounded delivery; core owns target admission and ACK, source/consumer epoch, clock mapping, reset and capability checks. Retain the live acquisition lease but mute its delivery while recorded input owns the gate. Stop/end/failure retires recorded messages, releases holds without a click and clears stale filter/mesh associations before waiting for fresh realtime; never restart hardware to satisfy Play or restore an old held pose.

Map original capture/publication QPC deltas into a fresh consumer epoch and virtual clock, retaining original clocks separately. Pause freezes replay time rather than skipping the paused wall-clock interval. Seek/range changes reset and causally warm processing without replaying historical click/drag events; target drawing, interaction, support ages and mesh association must use coordinated mapped time. Slow targets backpressure, pause pacing or fail visibly rather than silently dropping captures. These are new algorithms, not wiring to profile ACK.

PR 3 adds the same gate to compatible managed native runtime apps and the host transport. Playing is true only after a current run/session/document/consumer-bound adoption ACK. Old SDKs require rebuild/relaunch guidance; Debug background, Hand-off, unmanaged/browser-only and unsupported descendants are ineligible. Navigation, trusted Launcher child transitions, reconnect and late ACK/frame/mesh replies must retire the old source before replacement; a child without capability cannot inherit replay accidentally.

Both adapters retain the target's current preset/correction/filter/mesh, never the recorded profile. Named presets remain locked during managed app runs: compare supported live overrides or stop/relaunch with another preset. Preset unlocking and packaged/unmanaged replay are explicitly excluded. Later spec deltas must narrow existing correction-off/legacy replay exclusions to the retained formats rather than falsely claiming v2 support before delivery.

## Risks / Trade-offs

- [PR 175 not merged] → Stop at the plan; wait before implementation, then use its actual published entries and boundary tests.
- [Large native-to-panel data path] → Opt-in owned copies, fixed queue/chunk budgets, explicit overflow, synthetic native fidelity tests and targeted native compilation; browser tests alone cannot certify it.
- [Managed replay admission/clock mapping absent] → Separate Hands and app PRs with real consumer ACK/virtual-clock tests; disabled Play until the correct adapter exists.
- [Old bundles or navigation mix inputs] → Capability discovery, run/document/consumer fences, safe resets, fresh realtime admission and explicit unsupported guidance.
- [Disk/queue pressure or crash] → Streaming recoverable partials, bounded leases, atomic publication, revisioned metadata and honest early-stop/failure reasons.
- [Plugin/settings reload retires an active writer] → Integrate busy/drain lifecycle and next-take settings semantics; no browser-owned timers or unsafe code unloading.
- [In-checkout dev runtime restrictions / optional device SDK absent] → The browser UI remains reviewable; use an explicitly started inert synthetic provider for initial integration and report real-device/mesh gaps without installing optional runtimes automatically.
- [Later preset comparison expectation] → Keep the existing managed-run preset lock and explain stop/relaunch; no unrelated preset refactor.

## Migration Plan

Land PR 175 first, then implement this draft's outcomes after approval. Rebuild only affected application/native components when needed and use the existing in-place Restart to activate server code at the same dev URL. Keep the port-5192 launcher and isolated state alive between reviews; CSS swaps live and scripts/pages use the supported refresh/Restart path.

Enablement follows the selected embedded plugin's ordinary defaults; discovery does not create files or start capture. No existing data migrates. Disabling the plugin finalizes an active take within bounded cleanup and removes contributions while retaining files. Rolling back leaves the new library untouched and legacy recording behavior unchanged. The next two PRs add advertised playback capabilities only after their adapters work; no package exports recordings or live capabilities.

## Targeted Verification

- API/host tests: pinned Node/browser exports and import boundary, selected enabled owner, missing/conflicting owner, scoped routes, duplicate IDs, disable/reload/shutdown, absent optional capabilities, settings revision/busy behavior and Node-free browser dependency graph.
- Browser tests: existing console/open/resize/focus/reorder regression; Apps/Hands/shared-header placement; all ten library/capture states and four Record states; rename Enter/Escape/blur/blank; singular delete/cancel, keyboard track/range operation, light/dark and narrow layout. No production fixture session.
- Plugin tests: v2 round-trip precision and native flags/scores, bounded reader/writer, UUID/path/link refusal, revisions/concurrent clients, home vs projects vs model-runtime resolution, partial recovery, storage/queue failure, session replacement, hidden page/Pause, stalled-provider deadline, manual/limit/target-stop exactly-once finalization and post-save selection.
- Native tests: publication fidelity/count and ownership before latest-wins drops in app/headless paths, empty/rejected frames, callback lifetime, overflow and retired observations. Run only the changed native targets, not the full suite.
- Later PR acceptance: same file/current profile into Hands and a real managed app, adoption ACK, ordered delivery, mapped-clock Pause/seek/end, interaction release, transform once, recorded-pose mesh association and fresh realtime return. No claim that this planning pass or static mock proves those paths.
