# Spec Delta

## MODIFIED Requirements

### Requirement: Raw provider recording provenance

The retained v1 recorder SHALL receive validated provider frames before global geometry, filtering or scene mapping, preserving source, timing, sequence, capabilities and native signals in its bounded versioned format. Its replay SHALL validate provenance and apply its frozen portable profile exactly once. Existing formats SHALL remain unchanged. The new recorder plugin SHALL use the separate publication observation contract, not v1 replay or its profile authority.

#### Scenario: Record and replay with adjustments
- **WHEN** a live provider stream is recorded through the retained v1 recorder while nonidentity global adjustments are active and later explicitly replayed through that retained implementation
- **THEN** the file contains the raw published positions and native signals, not adjusted or filtered output
- **AND** replay uses a new epoch and the validated frozen recording-start portable profile once, without also applying the current live profile

#### Scenario: Recording ends or fills
- **WHEN** the source stops, retires its epoch or reaches a recording size, duration or frame-count bound
- **THEN** recording stops visibly with its real source provenance and no new camera session, silent drops or unbounded buffering

#### Scenario: New plugin observes headless publications
- **WHEN** the new recorder plugin subscribes to an already active Hands source
- **THEN** it receives owned validated raw publications before latest-wins drops through the public capability, without taking acquisition ownership or applying a frozen profile
