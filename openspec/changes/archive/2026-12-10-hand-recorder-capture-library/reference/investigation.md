# Hand recorder — sanitized public-source investigation

This companion preserves the approved proposal's relevant public code findings and implementation risks. It is not a new plan or proof of working input injection. Private source inventories, workstation paths, private plugin revisions and unrelated engine comparisons have been omitted. [The approved design](../design.md) controls delivery; [README](README.md) records the eleven settled decisions and the three-PR split.

## Ownership and existing foundations

The recorder belongs to core-owned `embedded/plugins/hand-recorder`, with `type: plugin`. The plugin owns capture/deadline orchestration, readable JSON/sidecars, library operations, file iteration/playback pacing and all Record/Recordings UI. Core contains only neutral extension hosting, raw-publication plumbing and target input safety adapters. Native providers retain their existing C ABI. Do not copy a tracker implementation or give the recorder another hardware-provider role.

Public foundations already inspected:

- `docs/embedded-extensions.md`, `packages/control-panel/src/plugin-manager.ts`, `extension-catalog.ts` and `component-resolver.ts`: embedded discovery, origin-qualified selection/enablement, contained `exports` and cross-plugin `references`. Declaring an arbitrary export does not activate a service.
- `plugin-config.ts` and `plugin-service.ts`: normal numeric config/default/min/max/step, revision-checked atomic Save, selected owner and writable integration home. Defaults can be read without writes. The normal Settings renderer in `ui/pages/app.js` already handles these fields; there is no need for a bespoke recorder settings page.
- `managed-tools.ts`, `debug-tools.ts`, `hands-tools.ts` and their embedded manifests: specific service factories, owned browser assets/routes, cancellation and close. These do not register arbitrary global header controls or console tabs.
- `ui/features/apps/app-run-header.js`, `ui/pages/index.html` and `ui/pages/hands.html`: Run/Pause/status are constructed directly. `ui/features/console/console.js` enumerates fixed Jobs/Logs/Debug tabs and corresponding status-bar items.
- PR 175's inspected v1 `@xr-build/plugin-api` publishes catalog/config/containment/hand/mesh helpers. At investigation time it did not provide generic panel-extension activation, a browser-safe host entry, header/tab slots or recorded-input admission. This is historical inspection, not a claim about a later merged version; re-check the merged API before implementation.

The API root has Node dependencies and is not a browser-safe import. All plugin access to core must use the published plugin API or its reviewed browser context/entry, not filesystem-derived core paths or private runtime ingress. Core cross-package imports also use published entries. Containment checks are consistency rules for trusted code, not sandboxing.

## New shared lifecycle and four extension points

Activate each selected enabled extension service once per panel/home, independently of opening its drawer. Reuse contained export resolution and standard config; add explicit version/capability negotiation, a scoped browser loader, owned routes/assets and shared UI helpers. Activation never starts hardware or capture. Disable/reload/shutdown retires listeners, routes, subscriptions and source handles with bounded finalization and a safe core fallback. Respect service busy/restart rules; do not silently replace an active writer or duplicate ownership across clients.

1. **Run controls:** an owned slot immediately after Pause on app and Hands headers, shared control/status helpers and current target state. The plugin owns its dot and Recording/Saving display; actual stop/error status retains priority.
2. **Console tab:** an owner-qualified tab after Debug with toolbar actions, a fixed transport strip, scrolling body and status-bar opener. Core keeps drawer sizing, focus, order and open/close state; plugin renders and operates the library.
3. **Raw publication observation:** read-only app/headless publications before native latest-wins drops, copied before borrowed callback memory expires. Include owner/session/epoch, dedicated publication sequence, original fields/clocks and explicit gap/retirement/overflow events. Use bounded asynchronous delivery without blocking acquisition or taking its lease.
4. **Recorded input:** advertised target capability with run/session/consumer-bound admission/release and actual adoption ACK, ordered bounded delivery and clock/Pause/seek/reset/retirement coordination. Plugin reads files/schedules; core gates live versus recorded input before existing processing. Profile ACK is not source adoption. Publish each target adapter only when it works.

The current plan delivers the first three points and capture/library in its first PR. Hands recorded-input support follows separately, then managed-app support. Do not substitute DOM-query injection, a separate tool page, copied core helpers or recorder-specific branches in core.

## Capture boundary and availability

Raw means provider-published panel-space hand observations after inference and rig conversion, before global correction, geometry, SDK smoothing/prediction and scene mapping. It is not camera imagery or unfiltered inference internals.

The headless worker currently keeps its newest validated packet. Browser raw subscribers run after transport/clock admission; the paused branch acknowledges without notifying those subscribers. Native observation therefore needs to happen before replacement in `native/provider-session/published_frame.h` and before app-host channel coalescing around `sink.hands` in `native/host/src/main.cpp`. Renderer sampling, debug topics and retained browser hooks cannot prove complete raw capture.

Copy borrowed data promptly and write asynchronously through bounded queues. On overflow, stop/finalize with the real reason instead of silently dropping samples or blocking the provider. Sanitized/rejected publications are diagnostic gaps, not intact raw samples. Preserve fresh empty hand sets and unchanged consecutive poses.

Record availability requires fresh valid publications for the active source/epoch, not an app-running flag or lifetime accepted count. Existing freshness is 250 ms; longer liveness retirement is separate. During capture preserve real gaps and finalize on deadline or actual source retirement/target stop.

Max duration is standard config `maxClipDurationSeconds`: approved default 120 seconds, integer range 5–600, step 1. Capture pins the effective limit and uses a plugin-owned backend monotonic deadline independent of render ticks, visibility and incoming frames. At manual finish, deadline or target stop, fence late observations, drain the accepted prefix and finalize exactly once. Target stop and maximum save without confirmation. Failed storage/overflow must not claim Saved.

## Input routing and clocks: new work, not existing support

`packages/runtime/src/index.ts` creates a private `HandFrameIngress` and feeds `channel.onHands` directly into it. Recorded-source admission/ACK and virtual-clock mapping do not exist in that inspected path. `hands-live.ts` and profile ACK deadlines are useful precedents, not a playback implementation.

- Resolve an eligible running consumer, not the selected project, browser route or channel URL. Debug background, Hand-off, unmanaged/browser-only and unsupported old bundles cannot claim adoption.
- Put the source gate before correction/geometry/filtering in the existing Hands and managed-app consumers. Keep the live acquisition lease but mute live delivery during replay. Recording and playback are mutually exclusive.
- Map original capture/publication clock deltas into a fresh source/consumer epoch and virtual clock, retaining original clocks separately. Sending historical timestamps through current freshness gates is insufficient.
- Pause must freeze replay time rather than skip elapsed wall time. Seek/range changes require reset and causal warm-up without replaying historical click/drag events. Slow consumers backpressure or fail visibly rather than silently drop captures.
- Stop/end/failure clears held interaction, stale filters and mesh association, then resumes only fresh realtime input without starting hardware or restoring a held pose. New source epochs fence old frames and mesh replies.
- Navigation, reconnect and Launcher child transitions require document/consumer-bound admission and retirement. A child without capability cannot inherit replay accidentally.
- Keep the target's current preset, correction, user transform, SDK filters and mesh. Geometry applies once. Named presets stay locked during managed app runs; use supported live overrides or stop/relaunch with another preset. Preset unlocking is not recorder scope.

Relevant public source: `packages/runtime/src/hand-source.ts`, `channel.ts`, `hand-profile-control.ts`, `packages/control-panel/src/hands-live.ts`, `host-runner.ts`, `ui/features/hands/hands-session.js`, `hands-session-wire.js`, `hands-view.js` and native host/session publication code. Existing correction/mesh policies remain authoritative.

## Storage, format and safety bounds

The server-supplied integration home is authoritative: explicit workspace selection, otherwise `XRB_HOME`, otherwise the existing user's `.xrbuild`. Append `recordings`. `XRB_PROJECTS_HOME` does not relocate it; do not use the different optional model-runtime resolver. Isolated development homes have independent libraries with no automatic copy-back. No personal path is part of the contract.

Readable v2 JSON uses `kind: xrbuild-hand-session`, `frameSpace: panel-metres`, `processing: provider-published` and `globalAdjustmentsApplied: false`, with source/session/epoch and original sequence/clocks. `samples[].sequence` is a dedicated publication counter, distinct from mixed host-channel `frame.seq`. Retain all 21 keypoints/scores and optional native signals at round-trip precision. [The example](recording-example.json) is entirely synthetic, including its IDs and clocks, and contains no profile or pipeline snapshot.

Immutable `<uuid>.json` plus revisioned `<uuid>.meta.json` retain name and non-destructive In/Out. Rename does not rename raw data. Stream into recoverable partial storage, validate/flush before atomic final publication, retain interrupted prefixes and never silently promote invalid data. UUID-only same-origin operations require bounded inputs, checked regular single-link files/parents, revision conflicts and per-file error reporting. Opening the library does not write defaults or recordings.

Do not reuse v1's 16-MiB/10,000-sample caps for longer v2 takes. Provisional independent v2 safety ceilings are 512 MiB or 600,000 observations, subject to fixture measurement in implementation. Real JSON size depends on precision, hand count and cadence; earlier size/queue/source failures must report their reason. Native HANDS size is `32 + 456 * hands` bytes; readable JSON is larger. Do not retain an entire clip in memory.

Retained `.xrbhands`/native/pose/media readers keep their own format, clocks and coordinate semantics. No automatic import, migration, calibration claim or profile application is included. User motion remains local/private and is not uploaded or bundled with apps/source exports.

## UI reference and acceptance limits

The mock reuses the repository's shared console/item/control CSS and actual Apps inline name editor as reference-only inlined assets. The production plugin must receive those helpers through the published browser host, not copy them. The real confirmation uses the recording name as its muted description. Ten 320-pixel drawer fixtures and four Record states illustrate layout and synthetic behavior only; the fixed strip remains below the tab toolbar while rows scroll.

Public documentation to consult: `docs/hands.md`, `docs/embedded-extensions.md`, `docs/hand-correction-plugins.md`, `docs/hand-mesh-plugins.md`, and the `hand-provider-session`, `hands-module`, `hand-input` and `hand-postprocessing` specs.

No real plugin discovery/disable, config save, native publication fidelity, disk durability/recovery, hidden-tab/provider-stall deadline, target adoption, clock/Pause/seek/end/return, no-mixed-input/phantom-gesture or mesh association is proved by this reference. Those require the owner-local tests and real target acceptance specified in the approved design/tasks; synthetic UI counters are not evidence of physical tracking quality.
