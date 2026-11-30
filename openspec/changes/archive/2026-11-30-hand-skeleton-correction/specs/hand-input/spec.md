## ADDED Requirements

### Requirement: Published correction capture contract

The runtime SHALL publish an immutable correction capture contract separately from provider ABI/wire and live SDK ingress. Capture data SHALL include 21 panel-metre joints, original acquisition evidence and mapped/provider clocks with source/epoch/sequence and generation tokens. Validation SHALL reject malformed data and return owned deeply immutable copies without altering provider buffers.

#### Scenario: Raw source mutation
- **WHEN** a caller validates a capture then mutates its original joint/evidence arrays
- **THEN** the checked capture retains the original values and neither its nested joints nor its evidence can be mutated

#### Scenario: Unsupported or unknown evidence
- **WHEN** capture evidence contains zero support or explicitly unknown confidence/timing
- **THEN** those facts remain distinct from coordinates and no confident observation or refreshed time is invented

#### Scenario: Complete admitted frame
- **WHEN** a capture contains up to 255 unique hands or a genuine empty hand set
- **THEN** the contract represents that complete set without truncating it to drawing capacity

### Requirement: Checked correction capture output

Capture-output validation SHALL require matching source/generation tokens, hand identities/order/count, 21 finite joints, unchanged capture wrist and per-joint unchanged/constrained/inferred/held provenance. It SHALL reject evidence/gesture edits and malformed or future held references, copy/freeze accepted data and compute displacement independently. Residuals SHALL remain diagnostics, not acquisition confidence.

#### Scenario: Wrong capture result
- **WHEN** output has a stale token, changed wrist/identity/count, invalid joints or incomplete provenance
- **THEN** validation fails without modifying the checked input

#### Scenario: Held joint
- **WHEN** a held corrected coordinate identifies an earlier supporting capture
- **THEN** its reference is retained separately from original acquisition evidence and consumer-computed displacement

### Requirement: Correction temporal ownership interface

The published plugin interface SHALL assign capture correction/smoothing and separate display-time prediction to the correction plugin through synchronous process/sample operations, plus reset/dispose. Its soft allowance SHALL be 2 ms, not a preemptive guarantee. Publishing this interface SHALL NOT activate correction or substitute SDK filtering for missing plugin temporal behavior.

#### Scenario: Capture-only refiner
- **WHEN** a refiner supplies corrected capture-time joints/provenance/residuals but no temporal adapter
- **THEN** the interface does not identify it as a complete smoothing/display-prediction plugin and integration remains required follow-up work

#### Scenario: Existing runtime use
- **WHEN** an app uses the runtime without an explicitly integrated correction plugin
- **THEN** the new contract entry alone invokes no callback and changes no existing filtering, prediction, gesture or native-signal behavior
