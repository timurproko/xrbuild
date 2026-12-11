# input-recording-storage Specification

## Purpose

Stores local app-input clips as independently typed tracks on a shared timeline, with bounded readable persistence and explicit recovery, without acquiring devices or granting replay authority.

## Requirements

### Requirement: Versioned separately stored tracks

A recording SHALL use readable xrbuild-input-session version 3 JSON with a UUID, finite duration in milliseconds, source provenance and independently versioned typed tracks. Each track SHALL store its own payloads separately and map samples onto one shared timeline. Unknown versions or codecs SHALL fail explicitly. No recorded profile SHALL control playback.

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

Owned journals SHALL retain checksummed bounded prefixes and durable generation/phase checkpoints. Recovery SHALL require an explicit action and established owner inactivity or explicit scoped offline confirmation. It SHALL preserve an honest incomplete reason, never invent input or silently reclaim unknown locks. Passive inventory SHALL NOT recover, promote or delete partials.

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

### Requirement: Existing library identity and privacy

Storage SHALL remain under the server-resolved integration home's recordings directory with immutable UUID JSON and version-one metadata using seconds for name/range/duration. Technical plugin/config identity SHALL remain hand-recorder. Input and partials, including typed text, SHALL stay local and excluded from logs, packages, exports and product fixtures.

#### Scenario: Isolated home and existing settings
- **WHEN** the storage foundation is used with a different project root or an isolated integration home
- **THEN** only that integration home's recordings child is used and existing duration settings, names and ranges retain their identity and units

#### Scenario: Build or diagnostics
- **WHEN** an app is packaged/exported or storage reports an error
- **THEN** no recording payload, typed data, credential or private input is copied into output or routine logs
