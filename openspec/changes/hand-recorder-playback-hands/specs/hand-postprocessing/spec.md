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

## ADDED Requirements

### Requirement: Correction temporal state follows admitted input

Admitted hand tracks SHALL use the shared input clock for correction capture/sample/support ages while retaining wall time for CPU and transport deadlines. Source/timeline discontinuities SHALL reset correction temporal/anatomy state without replacing its selection/settings or silently clearing failure policy. Warm-up SHALL be causal and suppress outward historical gesture/interaction events.

#### Scenario: Seek under correction
- **WHEN** an acknowledged seek replaces the timeline while correction holds unsupported joints
- **THEN** old support/anatomy cannot transfer to the new timeline and only bounded causal warm-up initializes the replacement processing state

#### Scenario: Correction is Off or fails
- **WHEN** the current configuration has correction Off or its existing runtime bypass policy activates during replay
- **THEN** ordinary shared raw/filter behavior remains authoritative and recorded input does not invent a successful correction state
