# Spec Delta

## MODIFIED Requirements

### Requirement: Raw provider recording provenance

The session SHALL expose validated raw provider observations before global geometry, filtering or scene mapping, retaining provenance and native signals without credentials or baked-in adjustments. Retained v1 replay SHALL use its frozen profile once. Admitted hand tracks SHALL use the running target's current processing through recorded input; existing formats SHALL remain unchanged.

#### Scenario: Record and replay with adjustments
- **WHEN** a live provider stream is recorded while nonidentity global adjustments are active and later explicitly replayed
- **THEN** the file contains the raw published positions and native signals, not adjusted or filtered output
- **AND** retained v1 replay uses a new epoch and the validated frozen recording-start portable profile once, without also applying the current live profile

#### Scenario: Recording ends or fills
- **WHEN** the source stops, retires its epoch or reaches a recording size, duration or frame-count bound
- **THEN** recording stops visibly with its real source provenance and no new camera session, silent drops or unbounded buffering

#### Scenario: New current-target replay
- **WHEN** a supported v2 or v3 hand track is admitted to running Hands
- **THEN** its existing applied profile/correction/filter/mesh policy stays authoritative and the recording loads no preset

## ADDED Requirements

### Requirement: Acquisition is retained behind recorded input

A recorded hand lease SHALL retain the existing worker/acquisition lease, authenticated socket, clock exchange, heartbeat and bounded live drain/ACK. Muted packets SHALL NOT enter hand processing/interaction/mesh or count as recorded input. Replay progress and producer/control health SHALL be separate. Replay SHALL not open, stop or reconfigure a provider; actual owner retirement SHALL still end replay.

#### Scenario: Long healthy replay
- **WHEN** replay lasts more than ten seconds while live viewport delivery is muted
- **THEN** normal replay is not mistaken for live-viewport inactivity and the same acquisition owner remains, while genuine process/control failure still retires it

#### Scenario: Muted observations arrive
- **WHEN** current live publications arrive behind the recorded gate
- **THEN** they are bounded/drained/ACKed without ingress, interaction or mesh observation and cannot build a future replay/live backlog

### Requirement: Fresh-only return to realtime

Release SHALL fence generations, discard muted pending packets and require a later source sequence with capture at/after the mapped release watermark, passing existing age/uncertainty/future checks. Resume from preserved Pause SHALL require post-Resume capture too. Missing data SHALL remain Waiting/Stalled, not empty detection/cached hold/fallback. Release ACK SHALL not falsely claim live readiness before this barrier.

#### Scenario: Stop with a recent muted packet
- **WHEN** drawer Stop occurs with an apparently fresh live packet pending
- **THEN** it is discarded and only a newly captured publication beyond both sequence/time watermarks can resume live input

#### Scenario: Pause retained through release
- **WHEN** recorded input releases while the target remains paused
- **THEN** recorded drawing clears without unpausing acquisition, and later Resume waits for a new post-Resume capture

#### Scenario: Actual Hands Stop or page loss
- **WHEN** the owning session stops, fails or retires its authenticated page
- **THEN** replay/ACKs/results retire with it and no delayed callback restarts acquisition or binds a replacement owner
