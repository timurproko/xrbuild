## ADDED Requirements

### Requirement: One-pass reading of a saved take

Opening a saved take SHALL read its raw file once, in blocks, to index it, run every check and compute its content hash, with the same interface and the same refusals as reading it in separate passes. A consumer MAY ask to see each checked event during that pass, so it need not read the file again. The file is read again only in the cases the scenarios name.

#### Scenario: Header after the tracks
- **WHEN** a valid file stores its header or a track descriptor after the events
- **THEN** it opens with the same hash and events as any other valid file

#### Scenario: First Play
- **WHEN** a take is played for the first time on a target
- **THEN** its events are judged during the pass that opens it, and a later Play of the same file does not judge them again
- **AND** replay into a running app starts in about 0.7 s for a 22 MB JSON take for now, measured and reported, and a file changed while it is opened is still refused

#### Scenario: Reads beyond the one pass
- **WHEN** a header or track descriptor follows its events, a table is asked for after a tile-only read has begun, or a take has just been linked into the library
- **THEN** the file is read again for that case only, the last through one pinned handle before anything else is published

#### Scenario: Background journal clean-up
- **WHEN** a verified journal is cleared in the background
- **THEN** the clean-up may hash the raw file; a saved still's response does not wait for it, and a cold viewer still hashes the take as part of its own verified read

### Requirement: Reading stays pinned to the opened file

Events of an opened take SHALL only be yielded while the file is the one that was opened, and a consumer that stops early SHALL still be told of a change.

#### Scenario: Edit between events
- **WHEN** the file is changed in place after its first event was yielded
- **THEN** the next event is refused as changed while pinned

### Requirement: Every frame of every hand for the viewer

A skeleton read SHALL keep every recorded frame and every hand of each, each under its provider's own hand identity, and SHALL frame the take by its valid joints only.

#### Scenario: Hands listed in another order
- **WHEN** a provider lists the same hands in a different order in a later frame
- **THEN** each hand keeps its identity and is never mixed with another

#### Scenario: More than two hands
- **WHEN** a frame holds more than two hands
- **THEN** none of them is dropped

### Requirement: Frames are reused for the same file

The result of a skeleton read SHALL be reused for the same file, identified by its size, modification time and change time, including after the take's name or range changes. Requests made while it is being built SHALL share it, and the memory it holds SHALL be bounded.

#### Scenario: Range edit after opening
- **WHEN** a take is opened and its In or Out point or name is then changed
- **THEN** its frames are served again without reading the raw file

#### Scenario: Same size, different bytes
- **WHEN** a take's file is replaced by one of the same size with its modification time restored
- **THEN** its frames are built again from the new file

### Requirement: Tile stills beside the take

A take SHALL have a small still, holding its clearest pose and the framing of the whole take, stored beside its raw file and collected during the read that verifies the take. For an older take it SHALL be built once on first request. Serving a still SHALL NOT read the whole raw file.

#### Scenario: Older take without a still
- **WHEN** a tile asks for a take saved before stills existed
- **THEN** the still is built once, saved, and served from disk afterwards

### Requirement: A still is used only while it is true

A still SHALL be used only while its recorded size, modification time and change time equal the raw file's and its framing is a finite box of positive size. Otherwise it SHALL be rebuilt, and it SHALL be published only if the raw file is still the one it was read from.

#### Scenario: Damaged or stale still
- **WHEN** a still is missing, damaged, framed with no size or from other bytes
- **THEN** it is rebuilt once and later tiles read only the new one

### Requirement: Verified journals are removed

The journal folder of a take SHALL be removed once the take's raw file and metadata are published and verified, and with the take when it is deleted. Only a journal whose manifest is released at its published phase, not marked recovered or under recovery, with no owner or recovery lock and whose recorded hash equals the raw file's SHALL be removed. Saved takes are never converted or deleted by this.

#### Scenario: Verified journal after save
- **WHEN** a take has published and verified
- **THEN** its journal folder is removed

#### Scenario: Journal that is not proven
- **WHEN** a journal is live, unreleased, recovered, owned, locked or its hash differs from the file's
- **THEN** it is left for recovery

#### Scenario: Delete that cannot finish
- **WHEN** a take's still cannot be removed during Delete
- **THEN** the take is left whole so Delete can be retried

## MODIFIED Requirements

### Requirement: Explicit recoverable partials

Owned journals SHALL retain checksummed bounded prefixes and durable generation/phase checkpoints. Recovery SHALL require an explicit action and established owner inactivity or explicit scoped offline confirmation. It SHALL preserve an honest incomplete reason, never invent input or silently reclaim unknown locks. Passive inventory SHALL NOT recover, promote or delete partials, except as Verified journals are removed states.

#### Scenario: Torn journal after crash
- **WHEN** explicit recovery finds a torn or invalid tail after a valid prefix
- **THEN** it can publish only the verified usable prefix as incomplete, retaining original evidence and recovery provenance
- **AND** it preserves damaged journals until explicit cleanup

#### Scenario: Active or uncertain owner
- **WHEN** a take is owned by a live process, ownership is unverifiable or the manifest/lock generation changed
- **THEN** ordinary recovery refuses rather than taking over its files

#### Scenario: Repeated recovery after commit
- **WHEN** recovery is repeated after metadata publication but before journal cleanup
- **THEN** it returns the same committed item after identity/hash checks without another UUID or row
