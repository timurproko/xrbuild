# input-recording-storage Specification

## Purpose

Stores local app-input clips as independently typed tracks on a shared timeline, with bounded readable persistence and explicit recovery, without acquiring devices or granting replay authority.

## Requirements

### Requirement: Versioned separately stored tracks

A recording SHALL use xrbuild-input-session version 3 with a UUID, finite duration in milliseconds, source provenance and independently versioned typed tracks, stored as readable JSON (version 3) or, for new recordings, in the binary take container that carries the same header, tracks and events. Each track SHALL store its own payloads separately and map samples onto one shared timeline. Unknown versions or codecs SHALL fail explicitly. No recorded profile SHALL control playback.

#### Scenario: Mixed take
- **WHEN** a clip contains hands, mouse and keyboard samples
- **THEN** each kind's payloads are stored in separate tracks and can be iterated independently without a format change or whole-clip loading
- **AND** one range and duration apply to their shared timeline

#### Scenario: Unsupported or malformed data
- **WHEN** input declares an unknown codec, mismatched source identity, nonfinite value, invalid sample reference or playback-settings authority
- **THEN** storage validation refuses it rather than relabelling or silently omitting that input

### Requirement: Unchanged hand codec

A v3 hand track SHALL wrap unchanged v2 sample/frame data in typed event envelopes, preserving source/session/epoch, capture/publication clocks and observation sequence. The single bounded reader SHALL normalize standalone validated v2 into one hand track without rewriting or relabelling stored files.

#### Scenario: Native evidence round trip
- **WHEN** a synthetic hand track contains repeated poses, valid zero-hand publications, optional signals, confidences and signed zero
- **THEN** storage preserves every admitted observation and finite numeric value without mapping actions, applying adjustments or inventing sensor sequence

#### Scenario: Legacy file and never-published track
- **WHEN** a standalone v2 file or a declared hand track without samples is encountered
- **THEN** the former retains its existing validation and the latter is represented explicitly as an empty track without manufacturing a valid hand publication

### Requirement: One deterministic active timeline

The format SHALL use active monotonic milliseconds, exclude target-paused time and retain original clocks/mappings. Each track SHALL store its own typed events with track and global clip sequences. A bounded watermark merge SHALL assign global order by offset and ingress tie order, failing on lateness. Duration SHALL include trailing idle gaps. Initial/checkpoint state SHALL be explicit and bounded.

#### Scenario: Delayed and equal-time sources
- **WHEN** a hand sample arrives after a keyboard event but maps to an earlier offset, or two events share an offset
- **THEN** iteration uses mapped time rather than network arrival, uses the declared ordinal for ties and retains each source sequence separately

#### Scenario: Pause and silence
- **WHEN** a take includes an app Pause and later idle or focus-loss intervals
- **THEN** paused wall time is excluded while ordinary silence remains a gap on the common advancing timeline without fake input

#### Scenario: Invalid timing
- **WHEN** offsets move backwards within a track, sequences lose input without gap evidence, cross an invalid clock segment or lie outside the clip interval
- **THEN** validation refuses the recording rather than clamping timestamps or reordering source history

### Requirement: Typed keyboard and mouse evidence

Mouse and keyboard codecs SHALL preserve declared observation scope, source sequencing, original times, provenance and lifecycle boundaries. Keyboard data SHALL distinguish physical transitions from text/composition/edit transactions. Storage SHALL accept app typing without consent or field suppression, but SHALL NOT read global clipboard data or full field snapshots.

#### Scenario: Interleaved physical key and text
- **WHEN** a fixture contains a key transition and its associated committed text transaction
- **THEN** both retain their distinct roles and correlation identity so a consumer need not apply text insertion twice

#### Scenario: Quiet source
- **WHEN** an available mouse or keyboard produces no events during a positive-duration take
- **THEN** its typed empty track and duration represent silence without a fabricated move or key transition

### Requirement: Bounded streaming storage

Writing, validation, recovery and iteration SHALL use explicit aggregate byte/count, per-record, track and memory bounds. Device/listener admission SHALL never wait for disk or network. Exceeding capacity or losing required input SHALL produce a terminal partial/error result, not a clean take with silently dropped events.

#### Scenario: High-rate or maximum-size fixtures
- **WHEN** synthetic maximum-hand and high-rate mixed-input fixtures reach advertised record, byte or queue limits
- **THEN** admission terminates at the verified bound, lifecycle termination remains available and allocation stays bounded independently of clip duration

#### Scenario: Large final clip
- **WHEN** a valid clip approaches the existing 512 MiB or 600000 aggregate-record ceiling
- **THEN** writer and reader stream it without parsing the whole document or retaining all samples in memory

### Requirement: Exactly-once atomic library visibility

Finalization SHALL be idempotent per take, preserve immutable UUID raw files and publish metadata only after complete validated raw bytes are synced. Metadata SHALL be the library visibility commit point. Retries or concurrent finish causes SHALL return the same result and SHALL NOT overwrite another item or create duplicate entries.

#### Scenario: Competing finish requests
- **WHEN** repeated requests ask one take to finish concurrently
- **THEN** they join one finalization result and publish at most one UUID raw file and one metadata sidecar

#### Scenario: Failure between raw and metadata
- **WHEN** a process exits after raw publication but before metadata publication
- **THEN** passive inventory shows no new completed entry and an explicit retry can reconcile that same immutable raw identity exactly once

#### Scenario: Filename or content conflict
- **WHEN** publication encounters existing different bytes, a linked path or a foreign lock
- **THEN** it refuses without replacing that data or claiming a successful save

### Requirement: Explicit recoverable partials

Owned journals, and a binary take that is its own journal, SHALL retain checksummed bounded prefixes and durable generation/phase checkpoints. Recovery SHALL require an explicit action and established owner inactivity or explicit scoped offline confirmation. It SHALL preserve an honest incomplete reason, never invent input or silently reclaim unknown locks. Passive inventory SHALL NOT recover, promote or delete partials, except as Verified journals are removed states.

#### Scenario: Torn journal after crash
- **WHEN** explicit recovery finds a torn or invalid tail after a valid prefix
- **THEN** it can publish only the verified usable prefix as incomplete, retaining original evidence and recovery provenance
- **AND** it preserves damaged journals until explicit cleanup

#### Scenario: Active or uncertain owner
- **WHEN** a take is owned by a live process, ownership is unverifiable, its owner note does not match it or the manifest/lock generation changed
- **THEN** ordinary recovery refuses rather than taking over its files

#### Scenario: Finished take whose metadata was not saved
- **WHEN** a take has its seal but no metadata and its writer has let go of it (its owner note is gone, or its owner has ended)
- **THEN** recovery publishes it under its own name even while the panel still runs, and refuses while the writer may still hold it; a writer that ended inside Save no longer holds it, so its sealed take is recovered once its owner is confirmed dead and no conflicting lock is held

#### Scenario: Repeated recovery after commit
- **WHEN** recovery is repeated after metadata publication but before journal cleanup
- **THEN** it returns the same committed item after identity/hash checks without another UUID or row

#### Scenario: An older journal claim outlives its holder
- **WHEN** legacy recovery or journal cleanup ends while holding the journal claim
- **THEN** explicit recovery of that take releases the claim only if it identifies an ended process on this computer
- **AND** a live, remote, mismatched, empty or unreadable claim is left untouched, even with offline confirmation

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

A journal SHALL be removed after its take is published and verified, and with the take on Delete, only if the manifest is released at its published phase, not recovered or under recovery, neither lock exists and the manifest hash matches the take file. At startup, the hash match is not required for an otherwise eligible journal when both its take file and metadata are absent. This SHALL NOT change saved takes.

#### Scenario: Verified journal after save
- **WHEN** a take has published and verified
- **THEN** its journal folder is removed

#### Scenario: Journal that is not proven
- **WHEN** a journal is live, unreleased, recovered, owned, locked or its hash differs from the file's
- **THEN** it is left for recovery

#### Scenario: Delete that cannot finish
- **WHEN** a take's still cannot be removed during Delete
- **THEN** the take is left whole so Delete can be retried

#### Scenario: Startup scans for journals of deleted takes
- **WHEN** Recorder startup encounters a non-UUID journal directory before a released, eligible journal whose raw file and metadata are gone
- **THEN** it leaves the non-UUID directory untouched and continues scanning, removing the eligible journal without recovering it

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

### Requirement: A library lock left by an ended process

The library lock SHALL name the take its operation is on and the process and computer that hold it. Explicit recovery of that take SHALL release a lock whose holder is on this computer and has ended, after removing the metadata copy that holder staged for the take, and SHALL then return the take (publishing it if it was not yet published) or report a committed Delete. Recovery SHALL NOT take over any other lock.

#### Scenario: A process ends inside Save's metadata stage
- **WHEN** a process ends while it holds the library lock in Save, before or after the take's staged metadata is linked into place
- **THEN** every operation that takes the lock reports the library busy until explicit recovery of that take releases it, and recovery leaves no staged metadata copy, publishes the take once and lets the library be edited again

#### Scenario: A lock recovery cannot release
- **WHEN** the library lock is live, held from another computer, left by another take's operation, empty or unreadable
- **THEN** recovery refuses with the reason and leaves the lock, the staged metadata and the take as they are

#### Scenario: Delete ends between the two renames
- **WHEN** a process ends after staging the take file but before renaming its metadata
- **THEN** passive inventory still shows every other take and does not change the files
- **AND** explicit recovery for that take restores the staged file without overwriting conflicting files and releases the ended local lock

#### Scenario: Delete ends after the metadata rename
- **WHEN** a process ends after staging the metadata and before removing all of its staged files
- **THEN** explicit recovery for that take removes only the verified staged files, reports it deleted and releases the ended local lock without publishing another take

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
