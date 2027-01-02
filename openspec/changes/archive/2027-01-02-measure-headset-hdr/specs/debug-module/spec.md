## ADDED Requirements

### Requirement: Headset Environment comparison
Debug Tests SHALL prepare matched Color and HDR packages before Play and compare the variants within the shared five-minute Play-to-Results deadline. The report SHALL state package sizes, launch-to-first-frame, HDR load time and frame times, identifying unread values as missing. Technical readings SHALL be collected off-head, with a wearer asked only for a visual observation.

#### Scenario: Preparation is stale
- **WHEN** the selected app or build inputs change after a package is prepared
- **THEN** the corresponding preparation is no longer ready

#### Scenario: A session changes while measuring
- **WHEN** the headset document or session changes during a sample
- **THEN** the earlier session's frames are not reported as the current sample
- **AND** cleanup does not stop a replacement run
