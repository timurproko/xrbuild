# Spec Delta

## ADDED Requirements

### Requirement: Playback consumes the sole contained reader

The recorder scheduler SHALL consume the capture foundation's single bounded reader for v2/v3 preflight, hash, tracks, ordered iteration and checkpoint lookup. It SHALL NOT parse raw files or build a second index. It SHALL pin contained selected IDs/revisions, retain incomplete integrity and reject unfinalized journals. Iteration SHALL finish/cancel before reader close on every terminal path.

#### Scenario: Mixed or incomplete verified clip
- **WHEN** the sole reader verifies a v3 clip, including a finalized complete:false prefix
- **THEN** playback retains its duration/integrity, admits the target-supported set and never consumes events at or beyond the verified Out frontier

#### Scenario: Legacy v2 clip
- **WHEN** the reader returns its normalized v2 hand track
- **THEN** scheduling preserves that hand-only provenance and original bytes without another parser or migration

#### Scenario: Selected file changes or reader is busy
- **WHEN** pinned identity/revision changes or a seek replaces an active iterator
- **THEN** old work retires, the iterator is settled before checkpoint/new iteration/close, and no stale result can deliver input

### Requirement: Storage state records retain ordered meaning

Normalization SHALL preserve original clocks, identities, clip/track order and state-only records. Checkpoint, focus, cancel, gap and clock-segment records SHALL have bounded non-activating handling through the same ordered frontier, not fabricated poses or silently lost sequences. Unsupported tracks SHALL be reported; an admitted kind without a lossless normalizer or within-budget representation SHALL refuse before adoption.

#### Scenario: Checkpoint between equal-time publications
- **WHEN** a checkpoint/state record occurs between admitted publications
- **THEN** it is acknowledged as non-activating state in recorded total order without inventing capture, click, text or a false data gap

#### Scenario: Unsupported mouse and keyboard in Hands
- **WHEN** a mixed clip targets the hands-only Hands adapter
- **THEN** other tracks remain stored/reported and cannot enter orbit, panel controls or a private unadvertised sink

#### Scenario: Supported kind cannot be normalized
- **WHEN** an actual target supports a track whose mode, state or bounds cannot be represented losslessly
- **THEN** the complete computed set refuses rather than omitting that supported track, truncating data or guessing text/default routes

### Requirement: Backend scheduler owns bounded pacing and reconciliation

The scheduler SHALL retain one global unconsumed event and bounded read-ahead, obey actual credit/state and preserve same-time order. Commands SHALL bind current lease/consumer/timeline; uncertain responses SHALL reconcile without blind resend. Pause, seek, range, Stop and Out SHALL retire or freeze the correct work without depending on drawer visibility or render ticks.

#### Scenario: Stalled consumer and closed drawer
- **WHEN** a due observation awaits consumption and the drawer closes
- **THEN** it cannot be overtaken/dropped, controls remain available and backend deadlines/state continue without a UI clock

#### Scenario: Seek or range supersedes data
- **WHEN** a new position/range replaces pending work
- **THEN** the previous generation cannot deliver, reconstruction uses the reader's causal history/checkpoints and the latest acknowledged state owns position

#### Scenario: ACK after an acknowledged cancellation generation
- **WHEN** Stop or reset revokes a request while its exact consumer ACK is in flight
- **THEN** the known retired ACK grants no credit and does not retire the healthy current consumer; a wrong identity still fails closed, and verified target retirement cannot be overwritten by late cleanup failure

#### Scenario: Out inside empty tail
- **WHEN** the declared admitted merge ends before Out
- **THEN** known gap time reaches Out and core releases without looping or waiting for a final browser command

### Requirement: Single acknowledged drawer transport

The existing recorder strip SHALL control one selected clip through acknowledged backend state and revision-safe seconds-to-milliseconds conversion. Selection SHALL release the former lease before changing without auto-Play. Stop SHALL retain position without stopping the target. The technical plugin identity/layout SHALL remain, with no track chooser, extra player, speed/loop or Play/Stop tooltips.

#### Scenario: Drag races a newer selection
- **WHEN** range/position edits overlap a selection or response-generation change
- **THEN** stale edits cannot retarget another clip and only the latest admitted acknowledged state updates the strip

#### Scenario: Paused target or position at Out
- **WHEN** Play adopts an already-paused target or restarts from Out
- **THEN** Pause is retained, and an explicit restart uses In without pretending a file open or profile response means Playing

#### Scenario: Capture or active file conflict
- **WHEN** capture owns the shared activity reservation or an edit/delete conflicts with an active clip
- **THEN** playback/file mutation refuses safely using the common ownership and library revision guards, never an independent in-memory-only flag
