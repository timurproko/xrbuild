# Spec Delta

## MODIFIED Requirements

### Requirement: Correction distribution remains explicitly deferred

Raw recordings SHALL retain provider data, not corrected frames or correction snapshots. Retained legacy replay SHALL stay correction-off; admitted hand tracks SHALL use their running target's current correction without loading a snapshot. Packaging, native export and publication SHALL keep existing correction omission/reporting. Output SHALL contain no live correction descriptor, author path, credential or false active claim.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed
- **THEN** raw samples retain their existing format and replay stays correction-off rather than adopting the live preset

#### Scenario: Build with a live correction selected
- **WHEN** a Hand app is packaged or natively exported with an enabled correction selected
- **THEN** Build proceeds without correction and its report explicitly names the omitted correction and states that the packaged app runs without it, without disabling Build

#### Scenario: Publication with a live correction selected
- **WHEN** a Hand app is published with an enabled live correction selected
- **THEN** web publication retains existing correction-off output without a live module handle or correction claim

#### Scenario: Correction disabled
- **WHEN** a Hand package or native export uses correction Off or a disabled correction choice
- **THEN** ordinary frozen skeleton profile processing remains supported and no correction module or live descriptor is included

#### Scenario: Admitted hand track
- **WHEN** a v3 hand track or supported v2 raw hand recording is acknowledged by the existing compatible running Hands target
- **THEN** its selected correction, filtering policy, settings and ordinary failure/bypass behavior process that input without a recording-owned pipeline or profile

#### Scenario: Current managed app adopts new raw input
- **WHEN** an eligible running managed app explicitly adopts a v3 hand track or normalized supported v2 raw hand input through the generic acknowledged track contract
- **THEN** its current correction, adjustments, filters and mesh remain authoritative without applying recording-start settings or a serialized correction snapshot
