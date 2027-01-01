## MODIFIED Requirements

### Requirement: One-pass reading of a saved take

Opening a saved take SHALL read its raw file once, in blocks, to index it, run every check and compute its content hash, with the same interface and the same refusals as reading it in separate passes. A consumer MAY ask to see each checked event during that pass, so it need not read the file again. The file is read again only in the cases the scenarios name.

#### Scenario: Header after the tracks
- **WHEN** a valid file stores its header or a track descriptor after the events
- **THEN** it opens with the same hash and events as any other valid file

#### Scenario: First Play
- **WHEN** a take is played for the first time on a target
- **THEN** its events are judged during the pass that opens it with the shared codec's checks, without copying a result that is discarded, and a later Play of the same file does not judge them again
- **AND** replay of a new-format take starts in 0.5 s or less, measured and reported
- **AND** replay of a 22 MB JSON take into a running app starts in under 0.5 s, measured and reported from Play to the first input the app accepts, each event is still delivered as an owned copy, and a file changed while it is opened is still refused

#### Scenario: Reads beyond the one pass
- **WHEN** a header or track descriptor follows its events, a table is asked for after a tile-only read has begun, or a take has just been linked into the library
- **THEN** the file is read again for that case only, the last through one pinned handle before anything else is published

#### Scenario: A large table built while another is served
- **WHEN** another large table is being served and a second take's build passes one batch of array bytes
- **THEN** that attempt is abandoned at once, its pass ends without reading the rest of the file, and the take is built again, once, when the served table is idle or finished; the abandoned attempt holds no table and is the only extra read, and the one verified build that is finally made serves its manifest and all its parts with no part read again

#### Scenario: Background journal clean-up
- **WHEN** a verified journal is cleared in the background
- **THEN** the clean-up may hash the raw file; a saved still's response does not wait for it, and a cold viewer still hashes the take as part of its own verified read

## ADDED Requirements

### Requirement: Large frame tables reach the viewer in bounded batches

The skeleton read SHALL answer a table of at most 4 MiB of array bytes whole. A larger table SHALL be described by its first answer and then sent in parts of at most 1 MiB of decoded bytes (the base64 JSON response of a part is about a third larger) over the same request path, all cut from the one verified build that answer named, keeping float32 and every frame, and the viewer SHALL put the parts together into the table the whole answer would have given.

#### Scenario: Ordinary recording
- **WHEN** a take's frame table is at most 4 MiB
- **THEN** it is answered whole in one response, as before

#### Scenario: Very large recording
- **WHEN** a take's frame table is larger than 4 MiB
- **THEN** no part carries more than 1 MiB of decoded bytes, the take's file is read once for the answer and all its parts, and the parts laid end to end are the table's bytes

#### Scenario: Build lost or take changed
- **WHEN** a part is asked for after its build expired or the take's file changed
- **THEN** it is refused and the viewer starts the take again once, and never shows frames from another file
