## MODIFIED Requirements

### Requirement: Frame admission and clock continuity

Every frame SHALL be validated before copying or SDK admission for bounded layout/count, finite values, legal signals and clocks, source identity, epoch and increasing sequence. Legitimate ABI values SHALL remain valid. A malformed hand or frame SHALL contribute no hand input and a counted non-fatal diagnostic; only persistent broken output SHALL fail acquisition. Capture time SHALL retain measured monotonic mapping. Invalid, stale, future or retired values SHALL NOT affect hands or interaction.

#### Scenario: Malformed provider frame
- **WHEN** a provider publishes an invalid size, count, pointer contract, numeric value, confidence, signal or timestamp
- **THEN** malformed data is excluded before admission, unsafe whole frames become empty observations where a safe clock/header exists, and a bounded diagnostic is recorded without fabricated hands
- **AND** a single rejected observation does not end acquisition, while persistently broken output ends with a clear reason and verified teardown

#### Scenario: Legitimate empty or low-confidence values
- **WHEN** an ABI-valid frame contains zero confidence, zero-filled optional data or no detected hands
- **THEN** it remains valid without invented joint positions, confidence rescaling or a session failure

#### Scenario: Tracker score a little over 1
- **WHEN** a provider publishes a finite joint confidence above 1 and at most 1.25, as a real tracker did at up to 1.04
- **THEN** the worker, raw hand publications, recordings and the Hands page admit that hand with the score unchanged, without rescaling or a counted rejection
- **AND** a confidence above 1.25 or below 0 stays malformed and excludes that hand

#### Scenario: One malformed hand among valid peers
- **WHEN** a safely bounded frame contains a malformed hand and a valid hand
- **THEN** the malformed hand is excluded, the valid peer is retained and the visible rejection counter advances

#### Scenario: Isolated malformed observations
- **WHEN** valid input resumes between sporadic malformed observations
- **THEN** earlier lifetime rejects do not accumulate into a persistent-stream failure
- **AND** old held interactions cannot survive a resulting empty observation

#### Scenario: Reportable rejection diagnostic
- **WHEN** rejection is shown during acquisition or in a persistent-stream failure
- **THEN** compact feedback includes a bounded rejected-value kind and joint index when applicable, plus counts, without raw poses, credentials, private paths or images

#### Scenario: Delayed previous session
- **WHEN** a frame arrives from a stopped epoch, wrong owner or non-increasing sequence
- **THEN** it is discarded even if a new session has selected the same provider

#### Scenario: Clock discontinuity
- **WHEN** clock mapping resets, uncertainty becomes unacceptable or capture time jumps backwards
- **THEN** existing hands and holds are cleared and no frame is admitted until a fresh valid mapping/session epoch is established
