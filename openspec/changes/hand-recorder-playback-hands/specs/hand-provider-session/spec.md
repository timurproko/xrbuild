# Spec Delta

## MODIFIED Requirements

### Requirement: Raw provider recording provenance

The session SHALL expose validated raw provider observations before global geometry, filtering or scene mapping, retaining provenance and native signals without credentials or baked-in adjustments. Retained v1 replay SHALL use its frozen profile once. Admitted recorded hand tracks SHALL use the running target's current processing through the generic recorded-input capability; existing formats SHALL remain unchanged.

#### Scenario: Record and replay with adjustments
- **WHEN** a live provider stream is recorded while nonidentity global adjustments are active and later explicitly replayed
- **THEN** the file contains the raw published positions and native signals, not adjusted or filtered output
- **AND** retained v1 replay uses a new epoch and the validated frozen recording-start portable profile once, without also applying the current live profile

#### Scenario: Recording ends or fills
- **WHEN** the source stops, retires its epoch or reaches a recording size, duration or frame-count bound
- **THEN** recording stops visibly with its real source provenance and no new camera session, silent drops or unbounded buffering

#### Scenario: New current-target playback
- **WHEN** a v3 hand track or supported v2 recording supplies admitted input to an already-running Hands consumer
- **THEN** its current preset/correction/filter/mesh policy stays authoritative and no recorded portable profile is applied

## ADDED Requirements

### Requirement: Acquisition continues behind recorded input

A running Hands worker SHALL retain its acquisition lease, bounded authenticated live draining, clock synchronization and health monitoring while a recorded hand track owns the consumer gate. Muted packets SHALL NOT enter processing or mesh. Release SHALL wait for a new post-release capture passing live freshness admission; no replay action SHALL start hardware.

#### Scenario: Transport Stop with live packets pending
- **WHEN** playback stops while the worker has pending muted observations
- **THEN** those packets are discarded and only a later fresh publication beyond the release sequence/time watermark can enter the new live input epoch

#### Scenario: Replay exceeds live viewport timeout
- **WHEN** recorded input is healthy but live viewport admissions have been muted for more than ten seconds
- **THEN** replay is not mistaken for live acquisition inactivity and the target is not stopped solely for that reason

#### Scenario: Actual owning session retires
- **WHEN** explicit target Stop, worker failure or owning-page retirement ends the Hands session
- **THEN** recorded delivery and its lease retire with it and no delayed packet or ACK can recreate acquisition
