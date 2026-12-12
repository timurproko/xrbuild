# input-capture-targets Specification

## Purpose

Provides passive, scoped identity/policy/lifecycle and source clock metadata for capturing input from an already-running target without granting acquisition or replay authority.

## Requirements

### Requirement: Authoritative scoped capture targets

Core SHALL publish bounded capture-target snapshots/subscriptions to the selected extension owner. Descriptors SHALL bind actual run/session epoch, header identity, enabled kinds, running state and acknowledged Pause with a monotonic transition time. Discovery SHALL NOT acquire devices, write defaults or register a replay consumer. Capture eligibility SHALL distinguish explicitly deferred kinds from unsupported non-deferred kinds.

#### Scenario: Unsupported enabled kind
- **WHEN** an app enables a non-deferred input kind without a capture adapter
- **THEN** its capture eligibility is unavailable rather than silently selecting a supported subset

#### Scenario: Target replacement
- **WHEN** a run/session ends or is replaced
- **THEN** its old descriptor retires and delayed capture controls cannot attach to the replacement

### Requirement: Original clock and source provenance

Capture metadata SHALL expose explicit source clock mapping/uncertainty and source/observation epochs while preserving original sample clocks. Launch metadata SHALL retain the resolved provider version or explicit unknown. Age/receipt time SHALL NOT substitute for a clock mapping.

#### Scenario: Fresh empty publication
- **WHEN** a valid source publishes zero hands with acceptable mapping/freshness
- **THEN** it qualifies as actual available input without inventing detected hands

#### Scenario: Invalid mapping
- **WHEN** clock mapping becomes unavailable, discontinuous or exceeds its uncertainty bound
- **THEN** capture refuses or ends honestly rather than assigning receipt-time offsets

### Requirement: Acknowledged Hands Pause

Standalone Hands Pause SHALL be bound to the authenticated owning page/session and acknowledged by the backend. Capture SHALL observe that acknowledged state independently of render frames. Existing app Pause SHALL retain its acknowledged lifecycle semantics.

#### Scenario: Another page attempts Pause
- **WHEN** a request lacks the current owning page/session authority
- **THEN** it cannot pause capture or alter the owner's session

#### Scenario: Long paused interval
- **WHEN** the current target pauses for sixty wall seconds and resumes
- **THEN** its recording active time remains frozen throughout and resumes without accumulating paused input

### Requirement: Authenticated delivered Desktop input producer

Core SHALL publish a bounded read-only producer for enabled mouse, keyboard and text input actually delivered to the current managed Desktop document. Authority SHALL bind the actual run, browser/main frame, document/source epoch, approved app surface and input policy. Native enqueue SHALL NOT prove delivery. Producer registration SHALL remain core-only; observing SHALL NOT record clips, acquire devices or grant replay authority.

#### Scenario: Real document delivery versus enqueue
- **WHEN** a native input send has no corresponding admitted document delivery
- **THEN** the producer publishes no delivered event merely because the send succeeded

#### Scenario: Retired or forged authority
- **WHEN** a page, extension, foreign frame, stale document or replaced run submits producer data or registration
- **THEN** it cannot create a producer or admit physical-input evidence for the current document

#### Scenario: Passive discovery and idle input
- **WHEN** a selected extension discovers or subscribes to an already registered idle producer
- **THEN** no app, device or recording starts and source liveness does not require recent digital events

#### Scenario: Navigation or renderer loss
- **WHEN** an approved document navigates, is replaced, changes child/policy or loses its renderer
- **THEN** old observations and control acknowledgements retire rather than transferring to the replacement

### Requirement: Delivered pointer and focus boundaries

The producer SHALL preserve delivered absolute movement, supported buttons, wheel values/units, pointer identity, modifiers and viewport/scale/mapping generation. It SHALL retain app focus, lost-capture and cancellation boundaries without inventing releases or recording input outside the focused app. Unsupported relative/pointer-lock modes SHALL be explicit. Focus loss SHALL NOT imply app Pause or require an invented explicit Resume.

#### Scenario: Buttons and wheel reach the app
- **WHEN** the app receives left, right, middle or extra-button transitions and horizontal or vertical wheel input
- **THEN** corresponding delivered evidence preserves button state, wheel units and the actual surface mapping

#### Scenario: Focus or capture is lost
- **WHEN** the app loses focus or pointer capture
- **THEN** an explicit boundary is published and outside-app input is excluded without a synthetic click, key-up or Pause

#### Scenario: Derived or unsupported movement
- **WHEN** a hand-emulated or replay pointer is dispatched, or the document enters an unsupported relative mode
- **THEN** derived/replay data cannot become physical evidence and unsupported coverage is unavailable rather than guessed

### Requirement: Delivered keyboard and text transaction evidence

The producer SHALL distinguish physical code/key/location/repeat/modifiers from delivered character, edit, paste and composition transactions. Each bounded transaction SHALL identify one authoritative route and resulting commit/cancel evidence; key or edit intent alone SHALL NOT count as committed typing. It SHALL NOT independently read clipboard contents, snapshot field values or claim text replay support.

#### Scenario: Ordinary typing and prevented edit
- **WHEN** trusted key delivery produces a browser edit, or the app prevents the editing intent
- **THEN** physical intent and resulting text are correlated without duplicate commits, and a prevented edit is not reported as inserted text

#### Scenario: Composition or delivered paste
- **WHEN** the app receives composition updates/commit/cancel or a paste's resulting edit
- **THEN** transaction evidence retains the delivered text, route and boundaries without an independent clipboard read

#### Scenario: Script-only or forged edit
- **WHEN** page code changes a field without admitted browser input or dispatches an untrusted edit event
- **THEN** it is not relabelled physical delivered typing or recovered by reading the field value

### Requirement: Observation readiness is not capture readiness

Sources SHALL expose registered observation availability independently of capture readiness. A source SHALL report captureReady:true only with verified registration, mapping, genuine applied-control state, supported enabled digital kinds and no pending control. Separately supplied Hands SHALL NOT make a digital source unready or become a kind it supplies. Legacy echoes and fabricated receipts SHALL NOT grant readiness. Readiness alone SHALL NOT start recording.

#### Scenario: Current idle producer
- **WHEN** a managed source has registered with valid clock mapping but no recent input
- **THEN** it is observable regardless of recent input, and capture readiness depends only on verified applied-control participation

#### Scenario: Legacy Pause echo or fake initial receipt
- **WHEN** a native/HTTP echo or synthetic initial application receipt is presented
- **THEN** it cannot grant applied-control support or make this source eligible for clip capture

#### Scenario: Pending control
- **WHEN** a Pause or Resume is in flight or the source retired after an unconfirmed edge
- **THEN** captureReady is false until a newer applied record restores verified state

#### Scenario: Independently provided Hands
- **WHEN** the current app enables Mouse and Hands and its digital source verifies Mouse delivery and applied control
- **THEN** digital capture readiness can be true without advertising hand delivery, while the recorder independently requires the matching eligible hand source

### Requirement: Bounded transient observation and provenance

Publication SHALL preserve original clocks, explicit mapping/uncertainty, source sequences and deterministic document delivery order. Every hop and subscription SHALL have finite event/text/state/count/byte limits and reserved control/terminal capacity. Overflow, gaps, discontinuities and retirement SHALL be explicit, not silently coalesced or truncated. No observer SHALL persist payloads, expose them in routine logs or spill them to disk.

#### Scenario: Slow subscriber and large text
- **WHEN** a subscriber falls behind or a publication exceeds an advertised byte/state limit
- **THEN** the affected handle or producer terminates with last-accepted and missing-sequence evidence while control/terminal delivery remains bounded and available

#### Scenario: Equal-time delivery and clock discontinuity
- **WHEN** several document events share a mapped time or their clock mapping becomes invalid
- **THEN** delivery ordinal preserves ties and invalid timing fails honestly rather than substituting arrival time

### Requirement: Applied Desktop Pause and Resume frontiers

A managed Desktop run with a delivered source SHALL apply Pause and Resume in a private document frame hook installed before app scripts, bound to run, document, source, command and revision. Each applied edge SHALL be published in-band as a control record that takes the next document sequence and per-kind watermarks. Native send, socket or HTTP acknowledgement SHALL NOT count as application.

#### Scenario: Events around an applied edge
- **WHEN** input is delivered before and after an applied Pause or Resume
- **THEN** publications with a lower sequence than the control record precede the edge, higher ones follow it, and the record itself classifies no input

#### Scenario: Control while frames are held
- **WHEN** the document is paused and a Resume or new input arrives
- **THEN** the hook still services the command and delivered input is still published, and no runtime hold the hook did not witness keeps frames frozen

#### Scenario: New document while paused
- **WHEN** navigation registers a new document while the run is paused
- **THEN** the hook applies the current state before registration and registration carries that applied state as the only initial receipt

### Requirement: Uncertain control results are never authoritative

The panel SHALL publish uncertainty when it sends a control command, with the last observed sequence as watermark, and SHALL NOT treat the requested state as known until the applied record arrives. It SHALL NOT backfill the uncertain interval or resend blindly. Stale, conflicting, newer and replacement results SHALL be fenced. An edge unconfirmed for five monotonic seconds SHALL retire the source without stopping the app.

#### Scenario: Lost or held result
- **WHEN** a Pause or Resume result is lost or held and later reconciled from the applied record or status query
- **THEN** state is unknown from intent until confirmation, the uncertain interval stays excluded, and no command is resent

#### Scenario: Unconfirmed past five seconds
- **WHEN** no applied record arrives within five seconds of intent
- **THEN** the source ends with terminal control-unconfirmed, capture pause stays unknown, and the app run keeps running

#### Scenario: Stale or competing command
- **WHEN** a receipt names an old revision, command or document, or a newer command arrives while one is uncertain
- **THEN** the stale receipt changes nothing and the newer command is refused rather than queued behind the uncertain edge

### Requirement: Late IME ends and capture-loss ordering

The observer SHALL keep a DOM-ended composition pending until its own native end arrives across a following composition start, SHALL discard unmatched native ends at composition boundaries and SHALL fault explicitly rather than drop a commit. A capture-loss cancel SHALL follow the transitions sent before it or the source SHALL fault explicitly.

#### Scenario: Native end after the next composition starts
- **WHEN** a native commit end arrives after the next composition's trusted start
- **THEN** both commits are published once in order, and a stale native end cannot let a page-forged end settle the new composition

#### Scenario: Down delayed past the capture-loss deadline
- **WHEN** capture is lost and the preceding down is not dispatched before the deadline
- **THEN** the source ends with capture-order-lost and no cancel is published before that down

### Requirement: Exact delivered-source capture association

A capture adapter SHALL join delivered-source identity to the actual running target, run epoch and authorized document/surface incarnation. It SHALL freeze that association for the take and retire rather than reattach after replacement. Discovery SHALL remain passive, and descriptor or policy mismatch SHALL refuse capture rather than attach another app's input.

#### Scenario: Same target name with different run or document
- **WHEN** discovery contains a stale run, foreign surface, replacement document or competing source for a similarly identified target
- **THEN** no mismatched source becomes eligible or replaces the pinned source during the take

#### Scenario: Source changes during arming
- **WHEN** source identity or readiness changes between reservation and observer attachment
- **THEN** start refuses with verified cleanup rather than recording an unverified source or transferring the take
