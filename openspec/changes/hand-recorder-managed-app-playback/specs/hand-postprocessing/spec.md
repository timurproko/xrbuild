# Spec Delta

## MODIFIED Requirements

### Requirement: Correction distribution remains explicitly deferred

Correction SHALL NOT be serialized into raw recordings or distributed snapshots. Legacy replay SHALL remain correction-off; explicitly adopted current-target raw-input playback SHALL retain that target's correction. Hand packages/native exports SHALL omit enabled correction and report it without refusing Build. Output SHALL exclude live descriptors, author paths and credentials; publications SHALL remain correction-off.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed through its retained legacy implementation
- **THEN** raw samples retain their existing format and legacy replay stays correction-off rather than adopting the live preset

#### Scenario: Build with a live correction selected
- **WHEN** a Hand app is packaged or natively exported with an enabled correction selected
- **THEN** Build proceeds without correction and its report explicitly names the omitted correction and states that the packaged app runs without it, without disabling Build

#### Scenario: Publication with a live correction selected
- **WHEN** a Hand app is published with an enabled live correction selected
- **THEN** web publication retains existing correction-off output without a live module handle or correction claim

#### Scenario: Correction disabled
- **WHEN** a Hand package or native export uses correction Off or a disabled correction choice
- **THEN** ordinary frozen skeleton profile processing remains supported and no correction module or live descriptor is included

#### Scenario: Current managed app adopts new raw input
- **WHEN** an eligible running managed Hand app explicitly adopts the new versioned recorded raw input through its acknowledged source contract
- **THEN** its current correction, adjustments, filters and mesh remain authoritative without applying recording-start settings or a serialized correction snapshot
