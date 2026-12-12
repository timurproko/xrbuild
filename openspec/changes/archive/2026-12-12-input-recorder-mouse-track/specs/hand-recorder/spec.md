## MODIFIED Requirements

### Requirement: Honest staged recording controls

Record SHALL sit immediately after Pause, red only for a running target with at least one enabled Mouse or Hands kind and compatible available sources for every enabled non-deferred kind, otherwise grey. Keyboard/text SHALL remain deferred and excluded, not recorded. During capture it SHALL be pressed with plain red Recording; finalization SHALL show plain Saving. Tooltip SHALL remain Record. Eligibility SHALL NOT start a provider or rely on running flags alone.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is available
- **THEN** Record remains unavailable with bounded internal guidance and no recording or synthetic source starts

#### Scenario: Unsupported enabled app input
- **WHEN** an app has fresh hands but also enables a non-deferred input kind without compatible capture support
- **THEN** Record is unavailable rather than recording only the hand subset

#### Scenario: Deferred keyboard alongside Mouse
- **WHEN** a capture-ready Mouse app also enables keyboard and delivers physical keys, text or composition records
- **THEN** only enabled Mouse and Hands tracks are captured, keyboard/text is dropped before persistence and a keyboard-only app remains unavailable

### Requirement: Flat single-selection Recordings console

Recordings SHALL be a tab beside Jobs, Logs and Debug in the existing console with a status-bar opener. Its idle empty state SHALL be exactly No recordings yet. Each flat row SHALL contain an inline-editable name and time range, with a kind summary in the existing detail text when validated metadata supplies it. Selection SHALL be singular, with no row disclosure, extra detail component, status chips, track chooser or per-row action cluster.

#### Scenario: Modified or keyboard selection
- **WHEN** the person selects another recording with modifiers or the keyboard
- **THEN** only that item is selected and becomes the single transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist and no capture/finalization is active
- **THEN** the drawer body shows only the standard centered plain No recordings yet. note, with no transport strip

#### Scenario: Mouse and Hands presence
- **WHEN** a new saved clip has validated Mouse or Hands summary metadata
- **THEN** the existing row detail shows its kinds without adding components or changing selection or transport behavior

### Requirement: Delivered-input privacy documentation

Recorder documentation SHALL retain the warning that clips may contain what was typed and distinguish source observation from recording. The observation seam SHALL carry delivered typing without field classification or filtering, but this capture scope SHALL persist only Mouse and Hands. Existing clips/settings SHALL remain unchanged.

#### Scenario: Seam available without clip integration
- **WHEN** the Desktop delivered-input producer is installed but its matching capture adapter is absent
- **THEN** documentation reports that distinction and Record does not silently start recording digital tracks

#### Scenario: Diagnostics and shipping
- **WHEN** the producer reports a fault or an app is packaged/exported
- **THEN** no typed payload or transient observation buffer enters routine logs or shipped output, and fixtures contain synthetic text only

## ADDED Requirements

### Requirement: Capture-ready Desktop mouse tracks

The recorder SHALL capture enabled Mouse from an already-running managed Desktop app through its capture-ready delivered source, alongside independently provided enabled Hands, under one activity reservation and active clock. Mouse SHALL occupy a separate bounded v3 track retaining source identity, original sequence/timing, absolute surface mapping, buttons, wheel and lifecycle boundaries. No system-wide or panel input SHALL be captured.

#### Scenario: Quiet mouse and mixed source
- **WHEN** a capture-ready app enables Mouse and Hands with independently eligible sources, or Mouse stays idle
- **THEN** one take freezes both enabled track descriptors, stores their events independently in deterministic global order and preserves quiet active time without fabricated input

#### Scenario: Hands module isolation
- **WHEN** standalone Hands is recorded while panel, drawer or camera controls receive mouse input
- **THEN** only its existing raw hand track is recorded

#### Scenario: Cancel and capture loss
- **WHEN** the source publishes focus loss, cancel or capture-loss evidence
- **THEN** the Mouse track preserves that boundary without fabricating a click, release or application Pause

### Requirement: Mouse applied-control fences and verified prefixes

Mouse capture SHALL exclude paused time and both control-uncertain intervals without backfill. Applied sequence frontiers SHALL be exclusive. Max SHALL use active time independently of input traffic. Bounded checkpoints, finalization and recovery SHALL retain only verified prefixes; source faults, gaps, overflow or retirement SHALL end the frozen take honestly and all stop causes SHALL join one save.

#### Scenario: Both uncertain edges and frontier equality
- **WHEN** Pause or Resume intent precedes its applied record, including events exactly at an exclusive frontier or overlapping it within clock uncertainty
- **THEN** uncertain events and time are excluded, confirmation never backfills them and an unconfirmable edge ends with explicit incomplete integrity

#### Scenario: Long Pause and idle maximum
- **WHEN** a take pauses for sixty wall seconds, resumes and later reaches Max while mouse input is idle
- **THEN** paused and uncertain time contributes nothing to Max and one backend save ends at the active-time fence

#### Scenario: Crash or source failure
- **WHEN** capture crashes after a checkpoint or the source retires, faults or exceeds bounds
- **THEN** explicit recovery or finalization publishes only a verified usable incomplete prefix, preserving honest known or unknown state and releasing activity only after verified cleanup

### Requirement: Replay-representable captured mouse evidence

Captured Mouse tracks SHALL pass the sole reader and existing mouse normalizer/scheduler preflight for a mouse-only target. Initial and periodic checkpoints SHALL describe verified state or explicit unknown, never invent neutral state. An event not representable by current mouse replay SHALL terminate capture at its verified prefix with a classified reason, never be rounded, silently dropped or advertised as replayable.

#### Scenario: Representable wheel and pointer
- **WHEN** pointer 1 produces absolute moves, consistent button transitions and pixel wheel input, including fractional wheel without CapsLock
- **THEN** the captured track passes mouse replay preflight without changing coordinates, wheel precision or modifiers

#### Scenario: Replay refusal at capture admission
- **WHEN** input has a non-1 pointer, unsupported wheel unit or Z, inconsistent button state, or CapsLock with back/forward state or fractional wheel
- **THEN** capture ends explicitly before that event and any published prefix remains accepted by the existing replay preflight

#### Scenario: Projection is not mixed replay
- **WHEN** a captured Mouse and Hands clip is preflighted against a mouse-only fixture target
- **THEN** Mouse is admitted and Hands is reported unsupported without claiming managed Hands or mixed-kind playback
