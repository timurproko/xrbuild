## ADDED Requirements

### Requirement: One-pass reading of a saved take

Opening a saved take SHALL read its raw file once, in blocks, to index it, run every check and compute its content hash, with the same interface and the same refusals as reading it in separate passes. A skeleton read SHALL keep every recorded frame, and its result SHALL be reused for the same file content, including after the take's name or range changes, and shared by requests made while it is being built.

#### Scenario: Range edit after opening
- **WHEN** a take is opened and its In or Out point or name is then changed
- **THEN** its frames are served again without reading the raw file

#### Scenario: Header after the tracks
- **WHEN** a valid file stores its header or a track descriptor after the events
- **THEN** it opens with the same hash and events as any other valid file

### Requirement: Tile stills beside the take

A take SHALL have a small still, holding its clearest pose and the framing of the whole take, stored beside its raw file, written when it is saved and, for an older take, once on first request. A still SHALL be used only while it matches the raw file's size and SHALL be rebuilt when missing or damaged. Serving a still SHALL NOT read the whole raw file.

#### Scenario: Older take without a still
- **WHEN** a tile asks for a take saved before stills existed
- **THEN** the still is built once, saved, and served from disk afterwards

### Requirement: Verified journals are removed

The journal folder of a take SHALL be removed once the take's raw file and metadata are published and verified, and with the take when it is deleted. Only a journal whose manifest is released at its published phase and whose recorded hash equals the raw file's SHALL be removed; a live, unreleased or unverified journal SHALL be kept for recovery. Saved takes are never converted or deleted by this.

#### Scenario: Verified journal after save
- **WHEN** a take has published and verified
- **THEN** its journal folder is removed

#### Scenario: Journal that is not proven
- **WHEN** a journal is live, unreleased or its hash differs from the file's
- **THEN** it is left for recovery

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
