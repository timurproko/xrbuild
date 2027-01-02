## MODIFIED Requirements

### Requirement: Recoverable, bounded video files

A clip SHALL be written as fragments and kept with a reason when it ends early. Its file SHALL decide its record (one whole fragment keeps it, none removes it; size and length come from the file), so two panels finishing one clip leave one outcome, even beside a delete. A live writer's clip SHALL not be finished by another, and a taken output name keeps its file and no clip. Recording SHALL not start below 1 GiB free or with free space unreadable and SHALL end saved under 256 MiB.

#### Scenario: Disk nearly full
- **WHEN** free space falls below 256 MiB during a recording
- **THEN** the recording stops, the clip stays playable and says the disk was almost full

#### Scenario: An interrupted video Delete
- **WHEN** a process ends after moving a video file for Delete and before removing all of its records
- **THEN** Recordings still lists the other clips, and recovery finishes that Delete only for the matching reservation and the ended local holder
- **AND** a conflicting file or a live, remote or unverifiable claim is left alone
