# Spec Delta

## MODIFIED Requirements

### Requirement: Correction distribution remains explicitly deferred

Raw recordings SHALL retain provider data, not corrected frames or correction snapshots. Retained legacy replay SHALL stay correction-off; admitted hand tracks SHALL use their running target's current correction without loading a snapshot. Packaging/native export/publication SHALL keep existing correction omission/reporting. Output SHALL contain no live correction descriptor, author path, credential or false active claim.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed through its retained legacy path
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

#### Scenario: Admitted current-target input
- **WHEN** an admitted v2/v3 hand track supplies the running target
- **THEN** the current selected correction, settings, filtering policy and ordinary raw-bypass/failure behavior process it, without recording-owned pipeline authority

## ADDED Requirements

### Requirement: Hand processing separates replay and wall safety clocks

Admitted hand capture/sample/support ages and mesh pose association SHALL follow mapped replay time. Correction CPU, transport/worker deadlines and original mesh dispatch-age admission SHALL retain wall time. Source/timeline/geometry/settings changes SHALL fence correction history, identity associations and late fits/topology. Optional mesh failure SHALL not block input consumption or authorize dropped hand observations.

#### Scenario: Late result while input is paused
- **WHEN** replay time freezes while a correction/mesh operation exceeds its wall safety allowance
- **THEN** frozen input does not make that work timely, revive a retired result or count mesh rendering as input ACK

#### Scenario: Geometry versus appearance
- **WHEN** geometry changes or only appearance changes during replay
- **THEN** changed geometry safely resets temporal input/contact/mesh state while appearance-only edits retain compatible processing and acquisition

#### Scenario: Mesh disabled or unavailable
- **WHEN** the current layer is None, unavailable or follows its ordinary failure path
- **THEN** skeleton replay and its consumer acknowledgements remain truthful without selecting another processor or re-acquiring input
