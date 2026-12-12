## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Observation readiness is not capture readiness

Sources SHALL expose registered observation availability independently of capture readiness. A source SHALL report captureReady:true and supported controls only when registration, valid clock mapping, a genuine initial applied control state and supported enabled kinds are verified and no control is pending. Legacy echoes and fabricated receipts SHALL NOT grant readiness. Readiness SHALL NOT itself enable digital clip capture.

#### Scenario: Current idle producer
- **WHEN** a managed source has registered with valid clock mapping but no recent input
- **THEN** it is observable regardless of recent input, and capture readiness depends only on verified applied-control participation

#### Scenario: Legacy Pause echo or fake initial receipt
- **WHEN** a native/HTTP echo or synthetic initial application receipt is presented
- **THEN** it cannot grant applied-control support or make this source eligible for clip capture

#### Scenario: Pending control
- **WHEN** a Pause or Resume is in flight or the source retired after an unconfirmed edge
- **THEN** captureReady is false until a newer applied record restores verified state
