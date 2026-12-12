## MODIFIED Requirements

### Requirement: Authoritative scoped capture targets

Core SHALL publish bounded capture-target snapshots/subscriptions to the selected extension owner. Descriptors SHALL bind actual run/session epoch, header identity, enabled kinds, running state and acknowledged Pause with a monotonic transition time. Discovery SHALL NOT acquire devices, write defaults or register a replay consumer. Capture eligibility SHALL distinguish explicitly deferred kinds from unsupported non-deferred kinds.

#### Scenario: Unsupported enabled kind
- **WHEN** an app enables a non-deferred input kind without a capture adapter
- **THEN** its capture eligibility is unavailable rather than silently selecting a supported subset

#### Scenario: Target replacement
- **WHEN** a run/session ends or is replaced
- **THEN** its old descriptor retires and delayed capture controls cannot attach to the replacement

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

## ADDED Requirements

### Requirement: Exact delivered-source capture association

A capture adapter SHALL join delivered-source identity to the actual running target, run epoch and authorized document/surface incarnation. It SHALL freeze that association for the take and retire rather than reattach after replacement. Discovery SHALL remain passive, and descriptor or policy mismatch SHALL refuse capture rather than attach another app's input.

#### Scenario: Same target name with different run or document
- **WHEN** discovery contains a stale run, foreign surface, replacement document or competing source for a similarly identified target
- **THEN** no mismatched source becomes eligible or replaces the pinned source during the take

#### Scenario: Source changes during arming
- **WHEN** source identity or readiness changes between reservation and observer attachment
- **THEN** start refuses with verified cleanup rather than recording an unverified source or transferring the take
