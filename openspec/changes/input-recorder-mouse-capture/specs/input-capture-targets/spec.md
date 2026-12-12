## MODIFIED Requirements

### Requirement: Authoritative scoped capture targets

Core SHALL publish bounded capture-target snapshots/subscriptions to the selected extension owner. Descriptors SHALL bind actual run/session epoch, header identity, enabled kinds, running state and acknowledged Pause with a monotonic transition time. Discovery SHALL NOT acquire devices, write defaults or register a replay consumer.

#### Scenario: Unsupported enabled kind
- **WHEN** an app enables a non-deferred input kind without a capture adapter
- **THEN** its capture eligibility is unavailable rather than silently selecting a supported subset

#### Scenario: Target replacement
- **WHEN** a run/session ends or is replaced
- **THEN** its old descriptor retires and delayed capture controls cannot attach to the replacement

#### Scenario: Deferred keyboard policy
- **WHEN** a target enables Mouse and Keyboard under the mouse-and-hands delivery scope
- **THEN** capture eligibility requires a ready Mouse adapter and explicitly excludes deferred keyboard/text rather than claiming typing coverage

### Requirement: Observation readiness is not capture readiness

Sources SHALL expose observation availability independently of capture readiness. A Desktop source SHALL report captureReady:true only with registration, valid mapping, verified applied controls, supported enabled digital kinds and no pending control or retirement. Separately supplied hands SHALL NOT invalidate digital readiness. Readiness SHALL NOT alone authorize recording; the recorder checks all non-deferred enabled kinds.

#### Scenario: Current idle producer
- **WHEN** a managed source has registered with valid clock mapping but no recent input
- **THEN** it is observable regardless of recent input, and capture readiness depends only on verified applied-control participation

#### Scenario: Legacy Pause echo or fake initial receipt
- **WHEN** a native/HTTP echo or synthetic initial application receipt is presented
- **THEN** it cannot grant applied-control support or make this source eligible for clip capture

#### Scenario: Pending control
- **WHEN** a Pause or Resume is in flight or the source retired after an unconfirmed edge
- **THEN** captureReady is false until a newer applied record restores verified state on a still-current source, and retirement cannot be reversed

#### Scenario: Separate hand source in a mixed target
- **WHEN** a Desktop app enables Mouse and Hands and the delivered source has verified its digital control/mapping state
- **THEN** it can report mouse capture readiness while the recorder independently requires the matching eligible raw-hand source before starting the mixed take
