# Spec Delta

## ADDED Requirements

### Requirement: Managed recorded-input eligibility

Managed recorded-input playback SHALL be offered only for the actual running panel-owned native Hand app with compatible host and runtime consumer support. Registration SHALL identify the active consumer independently of the selected project, channel connection or profile acknowledgement. Discovery and Play SHALL NOT start hardware, select a provider or enable disabled Hand input.

#### Scenario: Compatible app without a detected hand
- **WHEN** a managed native Hand app has registered compatible support but currently detects no hand
- **THEN** it can adopt recorded input without changing its launch source or opening a provider

#### Scenario: Unsupported consumer or context
- **WHEN** the current app has an older host/runtime, Hand disabled, or is an unmanaged, standalone packaged, browser-only, icon or background Debug consumer
- **THEN** app playback stays unavailable with the applicable capability or rebuild/relaunch guidance, without disturbing supported live input or starting another target

#### Scenario: Selection differs from running app
- **WHEN** the person selects a project other than the compatible app already running
- **THEN** playback eligibility and commands remain bound to the actual running consumer rather than that selection

### Requirement: Managed document-bound source adoption

A managed app SHALL acknowledge recorded-source adoption only after its current consumer has committed exclusive input gating and reset. Commands, frames and receipts SHALL be bound to the owning run, authoritative document, consumer and source operation. Send, queue and profile acknowledgements SHALL NOT count as adoption. Pending adoption and consumer liveness SHALL have finite wall-clock bounds.

#### Scenario: Adoption delayed or unacknowledged
- **WHEN** Play is sent but the current consumer has not acknowledged committing the source gate
- **THEN** the transport does not report Playing or deliver uncredited recorded captures, and expiry safely retires the operation

#### Scenario: Warm-up not yet acknowledged
- **WHEN** the current app has acknowledged adoption but has not acknowledged shared warm-up completion
- **THEN** the transport exposes Warming rather than Playing, using only the shared credited warm-up path

#### Scenario: Lost adoption receipt
- **WHEN** a consumer switches input but its receipt is lost before Stop or timeout
- **THEN** cancellation revokes that operation without trusting a late receipt, and unreachable cleanup remains unverified rather than claiming realtime restoration

#### Scenario: Foreign or stale acknowledgement
- **WHEN** a receipt comes from a channel observer, retired document, replaced consumer or wrong source operation despite matching the run ID
- **THEN** it cannot adopt input or change the current transport state

### Requirement: Managed navigation and Launcher fences

Navigation, redirect, route change, reload, reconnect, context loss, consumer replacement and run retirement SHALL retire app playback before replacement delivery. A trusted Launcher descendant SHALL inherit only its existing allowed provider/profile policy, never recorded-source ownership. A replacement SHALL require fresh authoritative registration and explicit Play; copied page metadata SHALL NOT establish authority.

#### Scenario: Compatible Launcher child
- **WHEN** a replaying Launcher opens a trusted compatible Hand child or returns from that child
- **THEN** the old source operation retires, and the newly registered current consumer can become eligible only for a new explicit Play

#### Scenario: Old or Hand-disabled Launcher child
- **WHEN** the current Launcher destination lacks recorded-input support or has Hand disabled
- **THEN** it cannot inherit recorded frames or acknowledge adoption, even if it carries the parent's run metadata

#### Scenario: Late reply across navigation
- **WHEN** an adoption, frame or mesh reply arrives after top-frame navigation, same-document route change or exact-address reload
- **THEN** it cannot affect the replacement document or restore retired playback

#### Scenario: Foreign frame or copied markers
- **WHEN** an iframe, popup, other browser or foreign route copies an eligible app's run and launch fields
- **THEN** it receives no recorded-input grant or consumer authority

### Requirement: Ordered bounded managed recorded delivery

The managed adapter SHALL preserve the shared recorded-input contract's causal control/data order, consumption credits, provenance and finite bounds through host transport. It SHALL NOT coalesce recorded captures, seed them to reconnects or broadcast them to other consumers. Overflow, invalid sequence and stalled delivery SHALL produce the shared backpressure or explicit failure behavior, never silent loss or unbounded buffering.

#### Scenario: Provider-rate recording exceeds render rate
- **WHEN** many recorded captures arrive between app renders within negotiated bounds
- **THEN** every admitted capture reaches processing in order exactly once, independently of ordinary live latest-wins delivery

#### Scenario: Occupied pose slot and Stop
- **WHEN** the shared single pose slot is occupied and Stop or retirement arrives
- **THEN** the old operation is fenced and cancelled through reserved controls within shared bounds, without granting extra frame credits or blocking acquisition

#### Scenario: Reconnect while recorded packets remain queued
- **WHEN** a new document or connection attaches after a source operation retires
- **THEN** no retained recorded frame or previous adoption receipt is used to seed its state

### Requirement: Managed replay clock and Pause coordination

A recorded app consumer SHALL use the shared mapped hand clock for capture processing, sampling, observation ages and hand interaction timing. Renderer Pause SHALL also freeze replay time and position without changing the app's unrelated clocks. Adoption, reset, Stop and liveness SHALL remain serviceable while paused. Watchdogs and mesh result delivery age SHALL continue on wall time.

#### Scenario: Long Pause and Resume
- **WHEN** replay is paused for ten wall-clock seconds then resumed
- **THEN** recorded position and hand support/grace do not advance during Pause, and resume continues without a skipped interval or catch-up burst

#### Scenario: Play and Stop while already paused
- **WHEN** an already paused compatible app adopts recorded input and then receives Stop
- **THEN** adoption preserves Pause, Stop clears recorded input/drawing without unpausing or stepping the app, and fresh live input is not drawn before Resume

#### Scenario: Seek preview while paused
- **WHEN** a paused managed consumer acknowledges seek and shared warm-up completion
- **THEN** the same viewport displays the new causal preview without resuming application simulation, advancing clip time or emitting historical interaction events

#### Scenario: Slow or suspended consumer
- **WHEN** hand delivery falls behind or the page is suspended
- **THEN** sampling obeys the shared delivery frontier and backpressure/failure policy rather than silently advancing beyond consumed input

#### Scenario: Mesh result delayed during Pause
- **WHEN** a mesh result exceeds its wall-clock delivery allowance while replay time is frozen
- **THEN** frozen hand time does not make that result fresh or permit a retired pose association

### Requirement: Managed source-switch interaction safety

Source adoption, seek/range discontinuity, failure, release and retirement SHALL clear owned hand temporal state and cancel hand holds without click. Shared causal warm-up SHALL emit no historical gesture, pointer or interaction actions. A gesture/contact already active at a discontinuity SHALL require release/exit and a new eligible edge before pressing. Unrelated mouse/controller state and author-owned app state SHALL NOT be reset.

#### Scenario: Source switch during a drag
- **WHEN** the SDK owns a hand-origin DOM press or 3D drag when input switches
- **THEN** it cancels that hold exactly once without a click or release action that commits it, and clears old filter, prediction, support and gesture history

#### Scenario: Seek into held gesture or contact
- **WHEN** Play, seek or range editing starts inside native/computed pinch, grab, penetrating poke or a volume activation region
- **THEN** the managed consumer uses the shared activation barrier and cannot invent a press until eligible visible neutral, exit or front-side retraction evidence and a later normal activation

#### Scenario: Repeated or hidden observations cannot re-arm
- **WHEN** a managed consumer warms up, loses hands, repeats a sampled capture or waits while its contact activation barrier is set
- **THEN** none of those events substitutes for the shared valid visible re-arm evidence or emits activation

#### Scenario: Realtime returns inside a contact
- **WHEN** the first eligible fresh realtime hand after release already overlaps a volume or touches, penetrates or lies behind a modal poke surface
- **THEN** the same shared contact barrier applies as for recorded adoption and permits normal later interaction only after its visible re-arm and subsequent activation conditions

#### Scenario: Bounded seek approximation
- **WHEN** a managed app seeks into a clip with earlier history longer or denser than the shared warm-up bounds
- **THEN** it uses only the shared bounded causal cold-start policy, refuses bound overflow rather than silently truncating, and does not claim whole-prefix equivalence

#### Scenario: Ordinary subsequent recorded interaction
- **WHEN** warm-up and re-arm finish and new eligible recorded gestures reach the current app
- **THEN** its existing interaction pipeline handles them normally without a separate recorded-event player

#### Scenario: Other input or application state
- **WHEN** a source switch happens while the physical mouse/controller holds a control or app-authored world state has changed
- **THEN** source cleanup does not cancel that unrelated input or claim to undo the application's state or external side effects

### Requirement: Managed replay keeps current processing authority

Recorded raw input SHALL enter before the running app's existing correction, geometry, filters, gestures and final sampled mesh processing. Its current acknowledged profile and run-only overrides SHALL remain authoritative, with geometry applied once. Recorded settings SHALL NOT be applied. Source changes SHALL NOT unlock named presets, persist run overrides or change acquisition policy.

#### Scenario: Recorded raw hands under current adjustments
- **WHEN** a compatible app adopts raw input while using nonidentity adjustment, correction and optional mesh
- **THEN** the input uses the app's current processing once, mesh receives its final sampled recorded pose, and the saved recording and presets remain unchanged

#### Scenario: Run-only edits during playback
- **WHEN** a supported geometry/correction or appearance edit is applied to the current run while replaying
- **THEN** geometry/correction uses its safe source-clock reset boundary and appearance-only edits preserve interaction, without writing the preset

#### Scenario: Compare a different named preset
- **WHEN** recorded input is active during a managed run
- **THEN** named presets remain locked, and another preset requires the existing Stop/relaunch path rather than a playback-specific unlock

### Requirement: Managed source-bound mesh retirement

The managed consumer SHALL invalidate held mesh, topology and pending result associations at source, seek, release and document boundaries. A reused hand ID SHALL NOT associate output with a different source generation. Mesh SHALL remain optional and retain its existing configuration, result-age and failure policy independently of recorded raw-input order.

#### Scenario: Old source result arrives late
- **WHEN** a result for the previous source or seek arrives after the new input reuses the same hand ID
- **THEN** neither its geometry nor topology is accepted for the new hand

#### Scenario: Optional mesh unavailable
- **WHEN** the same recorded captures run with None, delayed or failed mesh
- **THEN** recorded skeleton processing and gesture/interaction traces remain unchanged while mesh status remains honest

### Requirement: Managed fresh realtime return

Stop, range end, failed adoption and operational failure SHALL retire recorded input, cancel old hand state and admit only validated fresh realtime produced after the return fence. They SHALL NOT stop the app, restore buffered poses, start hardware or substitute a provider. Missing realtime SHALL leave empty hands with an honest reason. Loss of plugin/controller ownership SHALL trigger the same bounded safety path.

#### Scenario: Buffered live input during playback
- **WHEN** a live provider publishes distinguishable poses throughout replay and Stop occurs
- **THEN** no live pose enters recorded processing, and return rejects pre-fence buffered poses until a fresh post-fence publication arrives

#### Scenario: Tracker absent at range end
- **WHEN** replay reaches Out while the live provider has stalled, failed or never produced usable input
- **THEN** the app keeps running without hands, hardware does not start automatically and no recording pose is retained as realtime

#### Scenario: Fresh empty realtime publication
- **WHEN** the first valid post-fence realtime publication contains no hands and the target is not paused
- **THEN** it is accepted as actual realtime input without fabricating a detected hand

#### Scenario: Release while Pause persists
- **WHEN** recorded input releases while the app remains paused and realtime continues publishing
- **THEN** live data remains drained but muted and Resume requires the shared fresh post-Resume capture fence before live drawing

#### Scenario: Muted live input is not target loss
- **WHEN** a healthy recorded operation suppresses live viewport admission while acquisition validation, synchronization and heartbeats continue
- **THEN** zero live ingress does not itself time out the target or retire healthy playback

#### Scenario: Plugin or controller disappears
- **WHEN** the owning playback extension is disabled or its control connection disappears
- **THEN** the host/runtime retire the recorded operation within finite bounds and apply the same safe fresh-live return without a drawer timer
