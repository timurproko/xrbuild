## ADDED Requirements

### Requirement: Binary take format for new recordings

New recordings SHALL be saved as a binary `.xrtake` take (container version 4): a JSON head, checksummed deflate chunks of 200 ms (five to a one-second seek group), and an index and seal. Captured positions SHALL read back equal as float32, gaps, mouse and keyboard events SHALL keep their order, and nothing SHALL be dropped. Older formats SHALL stay readable through the same interface and SHALL NOT be converted.

#### Scenario: Round trip
- **WHEN** a take is written and opened
- **THEN** every event equals what was captured, with positions as float32

#### Scenario: Size
- **WHEN** a minute of two Headset hands or of Desktop input is saved
- **THEN** the take is at most 3 MB or 1.5 MB respectively

#### Scenario: Older takes
- **WHEN** a JSON v3 or v2 take is opened by the Recorder's reader, or a native `.hands` recording is replayed by its native path
- **THEN** it reads as before and is not converted

#### Scenario: Killed capture
- **WHEN** a capture process ends before the take is finished
- **THEN** the take file keeps every complete chunk, so that at the capture coordinator's normal cadence it loses at most the last second, opens as interrupted, lasts at least as far as its clock was known to have run (a quiet stretch is not cut off) and is published once by recovery, with no `.partial` folder

#### Scenario: Damaged finished take
- **WHEN** a take whose footer is all there and ends the file has a damaged chunk, index, trailing bytes or damaged seal bytes, in either seal field or both
- **THEN** it is refused rather than opened in part, and a saved take whose file no longer has the digest it was saved with is refused rather than shown as a shorter take

#### Scenario: Finished and complete are different
- **WHEN** a take ended because input was lost or the user stopped early
- **THEN** its file is finished (it has its footer) and its header says it is not complete

## MODIFIED Requirements

### Requirement: Versioned separately stored tracks

A recording SHALL use xrbuild-input-session version 3 with a UUID, finite duration in milliseconds, source provenance and independently versioned typed tracks, stored as readable JSON (version 3) or, for new recordings, in the binary take container that carries the same header, tracks and events. Each track SHALL store its own payloads separately and map samples onto one shared timeline. Unknown versions or codecs SHALL fail explicitly. No recorded profile SHALL control playback.

#### Scenario: Mixed take
- **WHEN** a clip contains hands, mouse and keyboard samples
- **THEN** each kind's payloads are stored in separate tracks and can be iterated independently without a format change or whole-clip loading
- **AND** one range and duration apply to their shared timeline

#### Scenario: Unsupported or malformed data
- **WHEN** input declares an unknown codec, mismatched source identity, nonfinite value, invalid sample reference or playback-settings authority
- **THEN** storage validation refuses it rather than relabelling or silently omitting that input

### Requirement: Explicit recoverable partials

A binary take is its own journal: every complete synced chunk is a checksummed prefix, and recovery publishes that file in place without a `.partial` folder. Owned journals of older captures SHALL retain checksummed bounded prefixes and durable generation/phase checkpoints. Recovery SHALL require an explicit action and established owner inactivity or explicit scoped offline confirmation. It SHALL preserve an honest incomplete reason, never invent input or silently reclaim unknown locks. Passive inventory SHALL NOT recover, promote or delete partials, except as Verified journals are removed states.

#### Scenario: Torn journal after crash
- **WHEN** explicit recovery finds a torn or invalid tail after a valid prefix
- **THEN** it can publish only the verified usable prefix as incomplete, retaining original evidence and recovery provenance
- **AND** it preserves damaged journals until explicit cleanup

#### Scenario: Active or uncertain owner
- **WHEN** a take is owned by a live process, ownership is unverifiable, its owner note does not match it or the manifest/lock generation changed
- **THEN** ordinary recovery refuses rather than taking over its files

#### Scenario: Finished take whose metadata was not saved
- **WHEN** a take has its seal but no metadata and its writer has let go of it (its owner note is gone, or its owner has ended)
- **THEN** recovery publishes it under its own name even while the panel still runs, and refuses while the writer may still hold it, including when the writer ended inside Save

#### Scenario: Repeated recovery after commit
- **WHEN** recovery is repeated after metadata publication but before journal cleanup
- **THEN** it returns the same committed item after identity/hash checks without another UUID or row

### Requirement: Existing library identity and privacy

Storage SHALL remain under the server-resolved integration home's recordings directory with an immutable UUID take file (`.xrtake` for new recordings, JSON for older ones, each named by its metadata's format) and version-one metadata using seconds for name/range/duration. Technical plugin/config identity SHALL remain hand-recorder. Input and partials, including typed text, SHALL stay local and excluded from logs, packages, exports and product fixtures.

#### Scenario: Isolated home and existing settings
- **WHEN** the storage foundation is used with a different project root or an isolated integration home
- **THEN** only that integration home's recordings child is used and existing duration settings, names and ranges retain their identity and units

#### Scenario: Build or diagnostics
- **WHEN** an app is packaged/exported or storage reports an error
- **THEN** no recording payload, typed data, credential or private input is copied into output or routine logs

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
