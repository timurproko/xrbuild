# Hand input delta

## ADDED Requirements

### Requirement: Exact gate-only capture correction
An explicitly invoked gate-only corrector SHALL preserve each admitted provider joint coordinate bit-identically and all provider scores, identities and clocks unchanged. It SHALL NOT apply learned lengths, anatomical reconstruction, model fitting, smoothing or prediction. Supported descendants of a held joint SHALL remain exact current observations unless independently rejected.

#### Scenario: Supported finite provider geometry
- **WHEN** a provider joint is supported and finite and is not an isolated geometric jump
- **THEN** its output coordinates are bit-identical to input even if its measured bone length varies or a neighbouring joint is held

#### Scenario: Pure repeated invocation
- **WHEN** identical immutable input and prior state are supplied twice
- **THEN** output and next state are identical without modifying caller-owned data or acquisition scores

### Requirement: Gate-only local fault admission
Gate-only correction SHALL reject unsupported or nonfinite joints and isolated jumps unconfirmed by chain neighbours and the palm. It SHALL reuse shared gating rather than duplicate it. Reliable coherent whole-hand motion SHALL never be gated by absolute displacement or speed. Any recent provider-geometry reference SHALL influence detection only, never output coordinates.

#### Scenario: High-score isolated fingertip teleport
- **WHEN** a positive-score fingertip jumps while its chain neighbours and palm remain coherent
- **THEN** its admission is rejected separately from its untouched provider score

#### Scenario: Coherent rigid motion
- **WHEN** supported whole-hand translation and rotation produce large coordinate displacements
- **THEN** all otherwise admitted joints pass through exactly without global speed rejection

#### Scenario: Unsupported arbitrary coordinates
- **WHEN** a zero-score or nonfinite joint replaces a previously supported measurement
- **THEN** arbitrary coordinates do not affect admission history or become current observation evidence

### Requirement: Gate-only bounded palm-local holds
Rejected joints SHALL hold their last admitted palm-local position through supported palm motion without extrapolation, using independent original support deadlines and the existing grace bound of at most 400 ms. Available joints SHALL identify observed or held provenance and genuine support references. Recovery SHALL release holds; cold missing history, expired required support or an unsupported wrist SHALL yield explicit unavailability.

#### Scenario: Palm moves while one finger joint is absent
- **WHEN** a joint loses support and the palm moves within that joint's grace period
- **THEN** only that joint's held position follows the palm, its support age increases and supported neighbours remain unchanged

#### Scenario: Recovery and expiry
- **WHEN** rejected evidence becomes admissible or its independent deadline expires
- **THEN** recovery returns the exact current provider point, while expiry returns explicit unavailability rather than extending a hold or fabricating fresh support

#### Scenario: Retired or stale capture context
- **WHEN** identity, side, source, epoch, geometry or configuration changes, or a stale capture arrives
- **THEN** retired history is not reused and stale input cannot refresh evidence or deadlines

### Requirement: Gate-only pre-filter ownership
The gate-only module SHALL declare pre-filter ownership, leaving subsequent smoothing and prediction to today's SDK. Until the shared ingress registration hook is merged into the default branch it SHALL remain self-contained and benchmark-only, with remaining registration documented. Registration SHALL use that hook rather than introduce another ingress path, change defaults or claim plugin-owned temporal processing.

#### Scenario: Ingress hook is not on the default branch
- **WHEN** the gate-only experiment is delivered before the reviewed hook is merged
- **THEN** offline composition is available without live activation, new preset controls or changes to SDK defaults

#### Scenario: Shared hook is available
- **WHEN** registration is implemented after the hook reaches the default branch
- **THEN** the module declares pre-filter behavior through the shared hook with its established reset and provenance contract

### Requirement: Visible clean gate audit
Clean replay SHALL report gated joint-frames over all eligible input joint-frames, unavailable coverage and exact-pass-through checks for every admitted joint. Every gated event on the clean rig recording SHALL identify original sequence, time, hand, joint and reason. The known ring-finger motion at capture sequence 4802 SHALL be inspected explicitly without substituting a replay-local counter for source identity.

#### Scenario: Real articulation resembles a fault
- **WHEN** clean ring-finger motion at sequence 4802 or any other clean motion is gated
- **THEN** its reason and effect remain visible as a possible false gate rather than being hidden by aggregate quality or corrected support

### Requirement: Gate-only SDK-relative benchmark acceptance
Both existing recordings SHALL compare raw, unchanged SDK defaults, gate-only and gate-only followed by SDK defaults on identical clean input and all thirteen existing fault schedules. Reports SHALL retain coverage, every failed target and explicit pass/fail for exactness, gated fraction, capture/display distance, still jitter, angle jumps, pinch, fault peaks/recovery and P95 cost. Missing output SHALL NOT count as zero error.

#### Scenario: Complete matched experiment
- **WHEN** the gate-only benchmark runs
- **THEN** reports identify exact revision, fixture hashes, settings, schedules, denominators, all/still joint-group distances, matched angle coverage, thumb-index aperture error and warmed per-input-hand cost

#### Scenario: Acceptance target fails
- **WHEN** quality exceeds its predeclared SDK-relative margin, pinch aperture P95 exceeds SDK by 0.5 mm, or P95 cost reaches 0.1 ms per hand
- **THEN** the failure is published without loosening thresholds, suppressing fixtures, modifying SDK defaults or presenting provider-reference distance as physical accuracy
