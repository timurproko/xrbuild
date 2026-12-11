# Spec Delta

## Purpose

Coordinates typed recorded application-input tracks on one acknowledged timeline, preserving current target settings and safe per-kind ownership while supporting independent capture and replay adapters.

## ADDED Requirements

### Requirement: Input-agnostic published contract

Core SHALL publish one versioned recorded-input contract with distinct registered kind/schema payloads. Core SHALL own target authority, kind gates, shared time/order, ACKs and cancellation; the plugin SHALL own files, iteration and pacing. A hand-only frame SHALL NOT be advertised as a generic input payload. Existing raw hand observation SHALL remain a separate hand-specific capability.

#### Scenario: Another kind adapter is registered
- **WHEN** a later controller or existing mouse/keyboard adapter is introduced
- **THEN** it declares its own schema, modes, units, bounds and consumer evidence while sharing coordinator ownership and timeline semantics

#### Scenario: No recorder is selected
- **WHEN** the recorder is absent or disabled
- **THEN** realtime input remains unchanged and discovery starts no provider or capture

### Requirement: Separable tracks and total clip order

A new generic clip SHALL store independently typed track streams with source/epoch/clock/mapping provenance, initial/checkpoint state, per-track sequence and global clip order. Events SHALL have shared timeline offsets and deterministic same-time tie order. Reader/writer memory SHALL be bounded. Existing hand-only formats SHALL remain explicitly typed, without relabelling or rewriting stored files.

#### Scenario: Mixed pointer and key observations
- **WHEN** a clip contains interleaved mouse and keyboard events with equal offsets
- **THEN** separate track streams retain their recorded global tie order and remain separable for later per-track enable/split without a format change

#### Scenario: Different producer clocks
- **WHEN** original observations use distinct mapped clocks or arrive late
- **THEN** the writer retains uncertainty/provenance and uses bounded lateness ordering or reports failure rather than calling receipt order synchronized capture time

#### Scenario: Existing v2 hand file
- **WHEN** a valid v2 hand recording is opened by the new reader
- **THEN** it is normalized as one hand track in memory and its bytes/header are not rewritten as a generic recording

### Requirement: Single reader and finalized verified prefixes

Capture SHALL own the sole bounded v2/v3 reader. Playback SHALL consume its published reader for scheduler/transport integration, not implement another parser/index. Finalized incomplete v3 clips SHALL retain/report integrity and permit supported-prefix playback only when endMs equals durationMs, every event precedes that frontier and a reason is explicit. Unfinalized journals SHALL NOT be admitted.

#### Scenario: Recovered finalized prefix
- **WHEN** the sole reader verifies a structurally finalized complete:false file with matching duration/end frontier, all events strictly before it and an explicit integrity reason
- **THEN** playback can admit its supported tracks within that prefix and state reports incomplete integrity rather than claiming a complete take

#### Scenario: Unfinalized or unverified input
- **WHEN** a journal directory or file without verified final structure/frontier is selected
- **THEN** it cannot reach adoption or be parsed by a second playback reader

#### Scenario: Scheduler opens a recording
- **WHEN** PR 179 integrates transport with the selected recorder component
- **THEN** it consumes input-recording-reader at embedded/plugins/hand-recorder/input-reader.mjs and openRecording(file) returns header, tracks, hash, stats, events, checkpoint and close

### Requirement: Application-only enabled-input scope

Capture SHALL include the running app's enabled input kinds, or hands alone in Hands, with no first-iteration kind chooser or extra exclusions. It SHALL include app typing without a new keyboard consent or editable/secure-field suppression. OS/system-wide input, panel/drawer/settings controls and Hands orbit/zoom SHALL NOT be recorded. An enabled kind lacking capture support SHALL be reported, not silently omitted.

#### Scenario: App typing and a quiet mouse
- **WHEN** an enabled keyboard delivers text to an app field while the enabled mouse delivers nothing
- **THEN** the keyboard text is included and the mouse track has a gap without requiring keyboard opt-in, recent mouse activity or a tracker

#### Scenario: Person operates the recorder drawer
- **WHEN** the person renames a clip or orbits the Hands view
- **THEN** those panel/camera actions do not enter application-input tracks

### Requirement: Automatic supported-track set

Playback SHALL automatically admit all recorded tracks supported by the actual target and retain/report unsupported tracks without claiming their delivery. There SHALL be no per-track chooser in iteration one. At least one supported track SHALL be required. Supported-but-disabled, unavailable or invalid tracks SHALL cause refusal rather than being silently omitted; all admitted tracks SHALL adopt atomically.

#### Scenario: Hands opens a mixed clip
- **WHEN** a running Hands session supports only the clip's hand track
- **THEN** its hand track is admitted on the full clip timeline, unsupported mouse/keyboard tracks remain intact and their delivery is not claimed

#### Scenario: One supported track cannot adopt
- **WHEN** a target supports the computed mouse/keyboard set but its keyboard sink is unavailable
- **THEN** no track in that set adopts and any tentative source change is safely rolled back

### Requirement: Actual consumer adoption acknowledgement

Adoption SHALL bind the actual running target, consumer, clip lease, track set and timeline, after source exclusion, adapter reset and clock installation. Only the exact current consumer ACK SHALL grant credit. Native send, profile ACK, HTTP success, cached capabilities or run flags SHALL NOT imply Playing. Lost/retired consumers SHALL not inherit leases on reconnect.

#### Scenario: Delayed old-document acknowledgement
- **WHEN** a consumer ACK arrives after navigation, cancellation or consumer replacement
- **THEN** it grants no credit and cannot change current source state

#### Scenario: Partial admission times out
- **WHEN** a five-second adoption allowance expires after tentative gates changed
- **THEN** all admitted-kind work is revoked and cleanup/live-resync evidence is requested without claiming that realtime already resumed

### Requirement: Exclusive scoped source ownership

One capture-or-playback activity SHALL own a resolved integration home at a time. One lease SHALL own the admitted kinds of an authorized target surface. Unrelated live kinds and emergency/security/shell controls SHALL remain separate. Commands SHALL be owner-scoped and authenticated; source or document identity changes SHALL retire rather than transfer the lease.

#### Scenario: Concurrent clients
- **WHEN** another client attempts capture or playback against the owned home/target kinds
- **THEN** it receives a conflict without takeover, mixed input or a second activity

#### Scenario: Only some kinds are admitted
- **WHEN** a clip owns mouse and keyboard but no controller kind
- **THEN** unrelated live controllers remain under their existing policy and ownership

### Requirement: Global consumption credit and backpressure

Recorded delivery SHALL be bounded, ordered and non-coalescing across all admitted tracks, initially with one global unconsumed event and declared per-kind budgets. Credit SHALL return only after actual kind consumption once. Exact duplicates SHALL not reapply; conflicting/out-of-order/retired/excess-credit events SHALL be refused. Control/cancellation SHALL bypass data credit.

#### Scenario: Key-up follows stalled movement
- **WHEN** a due pointer or hand event is delayed ahead of key-up on another admitted track
- **THEN** key-up cannot overtake it, the shared frontier buffers visibly and wall duration stretches without silent drops or catch-up bursts

#### Scenario: Lost receipt
- **WHEN** a client is unsure whether an event was consumed
- **THEN** state reconciliation or its exact bounded duplicate receipt proves consumption without a blind second application

#### Scenario: Oversized event or capture overflow
- **WHEN** a kind/aggregate budget or source queue is exceeded
- **THEN** the operation fails with the real reason rather than truncating text, dropping release events or blocking out-of-band Stop

### Requirement: Shared input clock and per-track gaps

All admitted tracks SHALL share one replay position/range and mapped input clock, with original clocks separate. Known gaps SHALL advance time and permit other tracks to continue; an unknown missing due event SHALL buffer/fail. Per-kind idle/loss rules SHALL apply without a universal hand freshness threshold. Control/transport/CPU watchdogs SHALL retain monotonic wall time; app timers SHALL not be globally virtualized.

#### Scenario: Idle keyboard and stale hand support
- **WHEN** no new keyboard event arrives during a known gap while a hand track loses support
- **THEN** shared time continues, the hand adapter expires its pose normally and keyboard idleness is not treated as a 250-ms failure

#### Scenario: Empty range inside declared tracks
- **WHEN** admitted tracks have no event between In and Out
- **THEN** position advances to Out without fabricated events, held-pose extension or indefinite waiting

#### Scenario: Recorded app pause versus focus gap
- **WHEN** capture observes acknowledged app Pause or ordinary focus/no-input loss
- **THEN** app Pause freezes recording time until Resume, while focus/no-input remains a track gap and does not create an explicit-resume pause mode

### Requirement: Max bounds active capture time

Max clip duration SHALL bound active recording time. Acknowledged target Pause SHALL freeze that clock; Resume SHALL rebase the backend monotonic remaining-time deadline. No separate wall-duration cap SHALL apply. Input traffic, visibility and rendering SHALL NOT enforce the deadline; independent wall control/transport/CPU safety deadlines SHALL remain.

#### Scenario: Pause exceeds the remaining active budget
- **WHEN** capture pauses longer than its remaining active duration and then acknowledges Resume
- **THEN** no active Max budget is spent while paused and the backend deadline uses the remaining active time from Resume

### Requirement: Pause neutralizes digital controls

Pause SHALL freeze the shared event frontier at an acknowledged boundary and cancel leased key/button/modifier/repeat/composition and pointer-capture state without click or text commit. Resume SHALL skip no clip time and SHALL NOT synthesize held downs from checkpoints. Per-kind continuous paused display behavior SHALL remain adapter-defined. Target Pause flags SHALL be preserved on adoption/release.

#### Scenario: Long pause with held modifiers and drag
- **WHEN** replay pauses for a minute while a modifier, key and mouse drag are held
- **THEN** owned digital state/capture is neutralized, no replay event fires during Pause and Resume requires later release/neutral then eligible new presses rather than restoring the holds

#### Scenario: Hand drawing and digital controls coexist
- **WHEN** mixed input pauses while hands are currently drawn
- **THEN** the hand adapter can retain its frozen pose/hold while leased digital controls still follow cancellation rules

### Requirement: Seek reconstructs input rather than application state

Seek/range transactions SHALL retire prior timeline work and reset all admitted adapters before an applied ACK. Reconstruction SHALL use bounded per-track checkpoints and intervening state without historical input actions. It SHALL not rewind app state, retype text or synthesize checkpoint-held presses. Half-open ranges SHALL remain revision-safe; changed selection SHALL release first without automatic Play.

#### Scenario: Key went down minutes before seek position
- **WHEN** seek lands within a long-held key/modifier/button interval
- **THEN** full checkpoint state is reconstructed silently, held controls remain disarmed until release and later eligible press, and a one-second lookback is not used as a keyboard state substitute

#### Scenario: Seek after an app action or typing
- **WHEN** the person seeks backwards after a click or text commit changed the app
- **THEN** only recording/input position rewinds and no old text, action or application state is undone or replayed during reconstruction

#### Scenario: Unknown state
- **WHEN** a needed checkpoint/state cannot be safely reconstructed
- **THEN** the adapter fails or remains explicitly disarmed awaiting resync, never invents neutral state or presses

### Requirement: Focus and pointer authority stay app-scoped

Recorded blur/cancel/lost-capture SHALL neutralize affected state and then allow gaps on the timeline without explicit-resume pause. Replay SHALL target its authorized app surface and current in-app focus, never panel fields or OS hooks. It SHALL not warp the OS cursor, steal physical capture or activate another window. A required unavailable sink SHALL fail visibly rather than skip due input.

#### Scenario: Focus boundary during a drag
- **WHEN** a recorded focus/capture-loss boundary occurs
- **THEN** the owned drag/capture cancels without click, following gap time passes and later valid input follows adapter re-arm rules

#### Scenario: Consumer authority is lost
- **WHEN** navigation or loss of the required app sink makes a due selected event undeliverable
- **THEN** the lease retires/fails without redirecting input, silent omission or an invented Pause-until-explicit-Resume state

### Requirement: Typing transactions are not duplicate key actions

The keyboard schema SHALL distinguish physical/logical keys, repeats/modifiers and text/edit/composition transactions. Replay SHALL apply each transaction once through a declared supported consumer route, without combining key defaults and a second text insertion. Captured app typing SHALL not depend on field suppression or consent controls absent from the person's first-iteration policy.

#### Scenario: Key creates committed text
- **WHEN** recorded raw-key, native-character and resulting text observations describe the same transaction
- **THEN** replay uses its authoritative route and commits the text once instead of producing duplicate characters

#### Scenario: Composition is interrupted
- **WHEN** Pause, seek, Stop or document retirement interrupts an incomplete composition
- **THEN** it is cancelled without deferred commit or historical text insertion on resumption

### Requirement: Per-kind safe release and live resynchronization

Stop, Out, failure and retirement SHALL revoke input, cancel adapter-owned state and await kind-specific live resynchronization without starting/stopping producers or changing target settings. Idle digital kinds SHALL not require a fresh hand publication. Currently held live controls SHALL not become synthetic presses. Cancellation SHALL require consumer evidence, not presumed harmless ordinary DOM key-up dispatch.

#### Scenario: Digital live source is idle after release
- **WHEN** replay releases keys/buttons while the app-scoped producer is alive but idle
- **THEN** explicit state/resync evidence governs neutral readiness without a hand timeout or fake event

#### Scenario: Cancellation has app-defined observers
- **WHEN** an adapter cancels owned state
- **THEN** it distinguishes cleanup from normal activation/default editing and acknowledges its supported mode without claiming universal rollback of arbitrary application side effects

#### Scenario: End inside a gap
- **WHEN** shared position reaches Out without another event
- **THEN** core releases input at Out independently of a final plugin command, without looping or stopping the app/module

### Requirement: Derived and replay input are not recaptured

Capture SHALL distinguish physical/source input from derived, replay and cleanup origins. It SHALL observe one declared pre-mapping boundary per kind and exclude replay-origin and duplicate downstream-derived representations. Existing producer ownership/health SHALL remain separate from replay progress.

#### Scenario: Hands emulate a DOM mouse event
- **WHEN** recorded hand input produces an SDK pointer event with mouse pointerType
- **THEN** it is not also captured or injected as a physical mouse event

### Requirement: Generic shared conformance and truthful support

Adapters SHALL share one versioned test-only trace/oracle harness with common and per-kind subsets through published testing entries. Common cases SHALL include cross-track order, digital cancellation, typing and gaps; the hand subset SHALL retain its contact oracle. Unsupported modes SHALL not be advertised because inert fixtures pass. Existing single transport/layout and local-data privacy SHALL remain unchanged.

#### Scenario: Both target adapters test hand contact
- **WHEN** Hands or the managed hand adapter runs the hand-contact subset
- **THEN** the same oracle rejects first-visible open-finger volume/penetrating/modal-poke activation until visible exit/retraction and eligible later re-entry

#### Scenario: No native text adapter yet
- **WHEN** generic schema/clock tests pass with inert keyboard consumers
- **THEN** that does not advertise real CEF, browser typing/default-action or pointer-capture support

#### Scenario: Input recorder is shown
- **WHEN** the generic recorder is installed or its state is displayed
- **THEN** it keeps the technical plugin/config identity and one flat-row transport, with no track chooser, extra row details, Play/Stop tooltips, OS macro or viewport change

#### Scenario: Typed fixtures or real local input
- **WHEN** input is captured or exercised in tests
- **THEN** synthetic text is used in committed fixtures and real payloads/partials stay local without routine logs, telemetry, package/source-export inclusion or automatic upload
