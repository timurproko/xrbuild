## MODIFIED Requirements

### Requirement: Recorder and Hands recording tests report each result
The Recorder photo and Hands test and the WebXR Hands recording test SHALL give each photo, take, refusal and Quest lane to the report as a reading saying whether it was stored and opened again, with its size or length and the reason it is missing. Checks that export a hand timeline SHALL report whether it was saved. The log SHALL round a take's length to 0.1 s and call the viewer's read-back samples preview samples.

#### Scenario: A photo and take that open again
- **WHEN** the Recorder photo and Hands test stores a photo and a 5.0633 s take that the viewer reads back as 48 samples
- **THEN** the log says `Hands: stored 5.1 s on desktop; opened again with 48 preview samples over 5.1 s.` and report.json holds both readings with the photo's bytes and size and the take's length

#### Scenario: A take that does not open again
- **WHEN** the Recorder cannot open a stored take again
- **THEN** its reading says stored but not opened, with the Recorder's reason, and the run fails with `Hands take did not open again.`

#### Scenario: A take that was never stored
- **WHEN** the run ends before the Recorder stored a take
- **THEN** its reading says not stored, with the reason, and the run is incomplete, not failed

#### Scenario: Hands not offered or refused
- **WHEN** the running app offers no Hands recording, or a Hands source refuses with a reason
- **THEN** the reading records that it was skipped or refused and why; a skipped Hands leaves the run incomplete and a refusal does not

## ADDED Requirements

### Requirement: Debug Tests fail on their own broken result
A Debug Test SHALL give the run each finding that shows its own result broken, in a few words, so the run fails: a stored photo, hand timeline or benchmark result that did not open again, a stereo photo drawn wrong, a Foveation unlike the one asked for, an input read while unticked, an Eye width Panel without effect, a Live Pointer change saved or kept after Stop, a dot off its ray's tip, a failed Wake hand-back, or a Quest connection answer of no.

#### Scenario: A Quest connection answer of no
- **WHEN** the Quest connection test reads Disconnected with the cable in
- **THEN** the run fails with `Stays Connected while plugged in: no.`

#### Scenario: A stray Live Pointer dot
- **WHEN** the page draws the dot 475 mm from its ray's tip
- **THEN** the run fails with `Dot 475 mm from the ray's tip.`, once however many rows read it

#### Scenario: A photo or result that is only missing
- **WHEN** a photo was not taken, a mono photo names why, or a benchmark part was not compared
- **THEN** that alone does not fail the run
