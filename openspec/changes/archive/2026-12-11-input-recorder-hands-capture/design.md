# Hands capture and approved Record UI

## Approval, baseline and authority

The coordinator approved this slice and implementation following publication of this plan. Main includes PR 181 `d2726228` and foundation PR 179 `e9ff41c5`. Consume **docs/recorded-input-contract.md revision 4** C1-C9, especially active-time Max, sole-reader ownership and explicit finalized partial prefixes. PR 177's archived reference remains the visual authority. No tracker/device is started for this change; synthetic input is explicit test data, never production fallback.

## Outcomes and ownership

1. Published neutral target/clock metadata and acknowledged Pause bind raw hand sources to actual running targets. Include managed-app providerVersion provenance.
2. Plugin-owned hands capture lifecycle uses existing inputActivityV1 and v3 storage, with bounded hand adapters, active-time deadline, exactly-once finalization and error/retirement handling.
3. Approved existing header/drawer UI exposes truthful Record, Recording/Saving/current-max and selected saved clips; user-facing Input recorder name, unchanged technical identity/config.

No replay adapters/transport, new player/viewport, per-track UI, mouse/keyboard capture or automatic recovery. A running app with any enabled unsupported input kind is unavailable (revision-4 C3). Hands records hands only, excluding orbit/zoom and all panel/drawer input. One capture/playback reservation per resolved integration home; no second device acquisition.

## Neutral target metadata

Add inputCaptureTargetsV1 to the scoped extension context and published types. It provides snapshot/subscribe of bounded descriptors containing targetId/targetEpoch/sessionId, headerId, kind, running/paused, authoritative transition monotonic time, enabled kinds and matching raw source descriptors. It grants observation metadata, never input injection/provider control. HostRunner snapshots launch-time input kinds/epoch and emits transition times; Hands snapshots its owning session without exposing credentials. Target identity changes retire a take, never transfer it. Debug/browser/unmanaged targets have no recordable native hand source.

Raw source descriptors gain explicit checked QPC-to-panel offset/uncertainty snapshots; original sample clocks stay unchanged. Do not infer exact mapping from captureAgeMs or receipt time. Pin source/observation epochs and mapping per take; monitor discontinuity/uncertainty and fail honestly. A fresh valid empty-hand publication enables Record; a running flag alone does not. Managed rawSources preserve the version from the resolved launch provider (unknown remains unknown).

Hands Pause currently freezes only its page. Add authenticated owner/session-bound Pause acknowledgement and propagate the acknowledged paused flag to both capture metadata and local view. The existing app Pause already ACKs the native command before updating RunState. Rendering, input traffic and drawer visibility do not own capture time.

## Capture service and timeline

The plugin creates one service per extension/home, independent of drawer mounts. Discover capabilities passively; no storage/default/device writes on GET. Start rechecks exact target/epoch/policy and all available raw sources, reserves inputActivityV1 before writer arming, pins max duration (120 default, integer 5-600 seconds), creates immutable source tracks and atomic observer start watermarks. At most 16 tracks. Unsupported kinds, stale/absent hands, activity conflict or incompatible clock refuse without claiming Recording.

Use panel performance monotonic time; each hand track pins a mapping from native QPC to that clock. Active intervals exclude acknowledged target Pause; focus/staleness/no samples are gaps, not global Pause. Keep a bounded interval history and emit a clock-segment event before the first publication in a resumed interval, preserving original sample capture/publish/sequence and signed-zero data. Admission uses capture time, never rewritten wall receipt. Events before arm, in paused intervals or at/after the stop fence are deliberately excluded; no fake empty frames/releases.

Use the existing v3 writer, bounded queue and global watermark. Proposed lateness allowance is 500 ms (above hand freshness/clock uncertainty), within the existing format ceiling. Independent backend timers advance active-time watermark and durable checkpoints at least once per active second. Max is an active-time deadline; Pause cancels/rebases only its remaining-time timer, wall cleanup/transport deadlines keep running. Check deadline on controls/admission as well as timers. Timer delay cannot admit offsets past Max or require a frame/visible renderer to stop.

States idle -> arming -> recording (including target-paused) -> saving -> saved|partial|error. Manual Record re-press, max and target stop join one finish promise and one take ID. Stop fences timestamp/source sequence and drains the already broker-accepted prefix within a bounded allowance before closing handles. Unknown/overflow/clock/source tails produce an explicit incomplete prefix/error, not clean lossless output. Extend the writer with a checked terminal-reason operation rather than enqueueing malformed dummy data. Storage failures retain recoverable partials. Never auto-recover on discovery.

Owner retirement/disable/shutdown stops admission and attempts cleanup within the existing five-second extension allowance; retain activity until writer cleanup is complete, never release while disk work is still active. If cleanup cannot be verified, keep the activity fail-closed and retain partials. Closing UI alone does not end capture. Busy state protects restart/settings. Active-file guards cover the saving take. Client command IDs/take IDs reconcile duplicates/ambiguous results; late responses cannot create or select a different take.

## Approved UI mapping

Use existing owned run-control mount and setStatus, with headerId matching actual target generation. Record stays after Pause, red only when eligible, grey when unavailable, tooltip exactly Record. While capturing it stays pressed with plain red Recording; while finalizing show plain Saving and disabled Record. Existing target-stop/error priority wins; stale status never attaches to a replacement header. No header timer or extra indicators.

During recording/saving show the existing single strip even when there are no saved rows: advancing red head, current/max, no In/Out/range editing, Play/Stop unavailable without tooltips. Pause freezes the head. Finish success refreshes the library and selects the new committed ID once, restoring normal range controls; no auto-Play. Rows remain name/time-range only. Surface genuine partial/error once through existing notifications, not a row chip. Preserve quiet closed-session polling and singular selection.

User-visible title/notifications/docs say Input recorder. Keep hand-recorder folder/id/package/config, max setting, UUID files and v1 seconds sidecars. No migration or new UI beyond the reference.

## Targeted synthetic verification

- Core: new capture-targets test plus raw-hand-publications, hand-session Pause/authentication, HostRunner lifecycle/provider metadata, plugin API surface/browser/boundary tests and check:types. Fake producer/clock, no native device open.
- Plugin service: new capture test with inert scoped sources, fake monotonic clock/timers and actual temporary writer/library. Fresh/empty data, unsupported enabled kinds, multiple clients, source mappings/precision, Pause 60 seconds, max without events/visibility, manual/target stop races, overflow/clock/retirement, exactly-one metadata/save and safe lease release.
- Browser: actual extension in isolated HTTP fixture/home with explicitly injected fake capabilities. Header eligibility/pressed/status, empty live strip, red head/current-max/no handles, Saving, committed selection, no tooltips/new rows/views, light/dark/narrow and drawer closure. Real state is backend-driven, not a production test endpoint.
- Run control-panel prerequisite/pin fixtures and embedded boundary steps as requested in the parent task, never the full root suite. Report failures, exact head and immediate CI snapshot without waiting. Stop every disposable fixture process; leave port 5192 untouched.

Physical tracker, genuine app/provider cadence and release/reacquisition remain later acceptance with explicit permission. None is claimed from synthetic tests.

## Open decisions

No product decision is missing: active-time Max, explicit partial recovery, all-enabled-kind eligibility, Hands-only scope, unchanged UI and stable identity were confirmed. If implementation reveals a contract conflict rather than an additive metadata need, report it before inventing a second activity/clock authority.
