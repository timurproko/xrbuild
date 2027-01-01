## ADDED Requirements

### Requirement: Binary take format for new recordings

New recordings SHALL be saved as a binary take file with extension `.xrtake` and container version 4: a JSON head, length-framed one-second deflate chunks each with a checksum, and a chunk index. Captured positions SHALL read back equal as float32, gaps, mouse and keyboard events SHALL keep their order, and nothing SHALL be dropped. Older formats SHALL stay readable through the same interface and SHALL NOT be converted.

#### Scenario: Round trip
- **WHEN** a take is written and opened
- **THEN** every event equals what was captured, with positions as float32

#### Scenario: Size
- **WHEN** a minute of two Headset hands or of Desktop input is saved
- **THEN** the take is at most 3 MB or 1.5 MB respectively

#### Scenario: Older takes
- **WHEN** a JSON v3, v2 or `.hands` take is opened
- **THEN** it reads as before and is not converted

#### Scenario: Killed capture
- **WHEN** a capture process ends before the take is finished
- **THEN** the take file keeps every complete chunk, loses at most the last second, opens as interrupted and is published once by recovery, with no `.partial` folder

#### Scenario: Damaged sealed take
- **WHEN** a take with an index has a damaged chunk or trailing bytes
- **THEN** it is refused rather than opened in part

## MODIFIED Requirements

### Requirement: One-pass reading of a saved take

Opening a saved take SHALL read its raw file once, in blocks, to index it, run every check and compute its content hash, with the same interface and the same refusals as reading it in separate passes. A consumer MAY ask to see each checked event during that pass, so it need not read the file again. The file is read again only in the cases the scenarios name.

#### Scenario: Header after the tracks
- **WHEN** a valid file stores its header or a track descriptor after the events
- **THEN** it opens with the same hash and events as any other valid file

#### Scenario: First Play
- **WHEN** a take is played for the first time on a target
- **THEN** its events are judged during the pass that opens it, and a later Play of the same file does not judge them again
- **AND** replay of a new-format take starts in 0.5 s or less, measured and reported, and a file changed while it is opened is still refused

#### Scenario: Reads beyond the one pass
- **WHEN** a header or track descriptor follows its events, a table is asked for after a tile-only read has begun, or a take has just been linked into the library
- **THEN** the file is read again for that case only, the last through one pinned handle before anything else is published

#### Scenario: Background journal clean-up
- **WHEN** a verified journal is cleared in the background
- **THEN** the clean-up may hash the raw file; a saved still's response does not wait for it, and a cold viewer still hashes the take as part of its own verified read
