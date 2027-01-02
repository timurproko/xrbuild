## MODIFIED Requirements

### Requirement: Recorder and Hands recording tests report each result
The Recorder photo and Hands test and the WebXR Hands recording test SHALL give each photo, take, refusal and Quest lane to the report as a reading saying whether it was stored and opened again, with its size or length and the reason it is missing. Checks that export a hand timeline SHALL report whether it was saved. Both tests SHALL read a take back through one reader of the Recorder's frame table and log its frames, with its length rounded to 0.1 s.

#### Scenario: A photo and take that open again
- **WHEN** the Recorder photo and Hands test stores a photo and a 5.0633 s take whose frame table holds 304 frames
- **THEN** the log says `Hands: stored 5.1 s on desktop; opened again with 304 frames over 5.1 s.` and report.json holds both readings with the photo's bytes and size and the take's length

#### Scenario: A take that does not open again
- **WHEN** the Recorder cannot open a stored take again
- **THEN** its reading says stored but not opened, with the Recorder's reason, and the run fails with `Hands take did not open again.`

#### Scenario: A take that was never stored
- **WHEN** the run ends before the Recorder stored a take
- **THEN** its reading says not stored, with the reason, and the run is incomplete, not failed

#### Scenario: Hands not offered or refused
- **WHEN** the running app offers no Hands recording, or a Hands source refuses with a reason
- **THEN** the reading records that it was skipped or refused and why; a skipped Hands leaves the run incomplete and a refusal does not

#### Scenario: The share of valid joints of a WebXR Hands take
- **WHEN** the WebXR Hands recording test reads back a take of three frames whose hands report 21 and 14 of their 21 joints valid, sent whole or in parts
- **THEN** the log says `3 frames read back, 83% of joints valid` and the take's reading holds 83 as its valid joints

#### Scenario: A readback that never answers
- **WHEN** the Recorder's answer to a take's readback, or to one of its parts, never comes
- **THEN** the take's reading says stored with its opening unknown, and the run is incomplete, not failed
