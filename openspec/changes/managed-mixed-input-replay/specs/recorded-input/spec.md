# Spec Delta

## MODIFIED Requirements

### Requirement: Managed hands delivery through current processing

An authorized managed app with Hand selected and matching native/runtime support SHALL admit one representable hands track as its hand input, including in stereo. Replay SHALL reuse current hand processing, profile, correction, geometry, interaction and optional mesh settings. Live hand observations SHALL not enter that pipeline while replay owns hands; acquisition and unrelated input SHALL remain unchanged.

#### Scenario: Writer-created hands clip reaches the app
- **WHEN** a synthetic v3 hands clip passes the sole reader and existing backend into a compatible managed target
- **THEN** each admitted observation and ordered state record reaches the actual app hand consumer in offset/clip order before its consumption ACK
- **AND** current geometry applies once without loading recorded settings or substituting mesh/render/socket completion for consumption

#### Scenario: Missing support or multiple hand sources
- **WHEN** Hand is disabled, required native/runtime support is absent, or multiple supported hand tracks cannot be represented
- **THEN** support is absent or adoption refuses before gates change, without silently dropping an otherwise supported track

#### Scenario: Mixed supported kinds remain deferred
- **WHEN** a target peer lacks the negotiated frontier support needed for mixed supported-kind transport
- **THEN** preflight refuses mixed playback before changing ownership, while unsupported stored tracks remain honestly reported

#### Scenario: Mixed supported kinds share transport
- **WHEN** the backend is asked to play supported mouse and hands tracks into the same authorized managed app
- **THEN** both adopt together and every admitted event follows the shared clock, global order and applied consumption credit
- **AND** unsupported stored tracks remain honestly reported without entering another sink

### Requirement: Single acknowledged drawer transport

The existing recorder strip SHALL control one selected clip through acknowledged backend state and revision-safe seconds-to-milliseconds conversion. Selection SHALL release the former lease before changing without auto-Play. Stop SHALL retain position without stopping the target. The technical plugin identity/layout SHALL remain, with no track chooser, extra player, speed control, visible loop control or Play/Stop tooltips.

#### Scenario: Drag races a newer selection
- **WHEN** range/position edits overlap a selection or response-generation change
- **THEN** stale edits cannot retarget another clip and only the latest admitted acknowledged state updates the strip

#### Scenario: Paused target or position at Out
- **WHEN** Play adopts an already-paused target or restarts from Out
- **THEN** Pause is retained, and an explicit restart uses In without pretending a file open or profile response means Playing

#### Scenario: Capture or active file conflict
- **WHEN** capture owns the shared activity reservation or an edit/delete conflicts with an active clip
- **THEN** playback/file mutation refuses safely using the common ownership and library revision guards, never an independent in-memory-only flag

## ADDED Requirements

### Requirement: Mixed registered-kind scheduling and frontiers

All admitted kinds SHALL use one bounded ordered scheduler, replay clock and global consumption credit. Per-kind sampling frontiers SHALL describe actual next unconsumed input, not a global successor from another kind. Timing metadata SHALL remain bounded and negotiated; scheduling SHALL depend on registered kind policies rather than fixed kind names. Single-kind and older-consumer behavior SHALL remain compatible.

#### Scenario: Interleaving and equal offsets
- **WHEN** a clip interleaves mouse and hands events, including several events at the same offset
- **THEN** actual consumers apply them once in offset and clip-sequence order with no later event overtaking an unacknowledged one
- **AND** neither independent native slots nor receipt timing creates independent transport credit

#### Scenario: Another kind precedes the next hand observation
- **WHEN** mouse has several due events before the next hand observation and hand sampling would otherwise advance beyond that observation
- **THEN** the hand frontier remains the next unconsumed hand offset while the global clock respects the earliest admitted event
- **AND** correctly ordered hand delivery passes the unchanged strict event-frontier check

#### Scenario: Empty or sparse track
- **WHEN** one admitted kind has an empty track or a known long gap while another supplies events
- **THEN** the shared timeline proceeds without fabricated neutral input, hand freshness rules on mouse, or waiting for nonexistent data
- **AND** an unknown missing due event instead buffers the whole timeline and fails within its wall deadline

#### Scenario: Compatibility and future registration
- **WHEN** a single-kind clip or an older consumer is used, or a test-only future kind registers a reconstruction policy
- **THEN** existing single-kind semantics and older request shapes remain, and the generic scheduler needs no new kind-name branch

### Requirement: Atomic mixed transport and kind-specific reconstruction

Play, Pause, Resume, seek, range/repeat reset, Stop and Out SHALL operate on the complete admitted set under one transport transaction. Reconstruction SHALL use each registered kind's checkpoint/history policy silently and within its own bounds. No partial success SHALL be reported as Playing. Max-duration-finalized clips SHALL end all admitted replay at their verified frontier without a new wall-duration cap or capture change.

#### Scenario: Pause holds different input semantics on one position
- **WHEN** the app pauses with a replay mouse press and continuous hand hold
- **THEN** mouse cancels without activation, hands freezes its existing continuous state, and the common position remains fixed until Resume
- **AND** Resume cannot recreate the mouse press or inherit armed hand contact from before the discontinuity

#### Scenario: Paused mixed seek
- **WHEN** seek or range replaces a mixed timeline while the app remains paused
- **THEN** mouse reconstructs checkpoint plus required digital history and hands reconstructs only its accepted one-second causal prefix
- **AND** no historical click, scroll, pinch/grab activation or mesh dispatch occurs, and both acknowledge the same paused position before preview is committed

#### Scenario: Repeat is a whole-set discontinuity
- **WHEN** the backend explicitly requests a range repeat
- **THEN** all admitted kinds reset to In together using a new timeline and normal silent reconstruction/re-arm, without a separate kind clock or visible loop control
- **AND** default non-repeating playback and single-kind behavior remain unchanged

#### Scenario: Stop, end and maximum-duration boundary
- **WHEN** Stop, Out, end of clip or the verified end of a max-duration-finalized synthetic clip is reached, including an empty tail or paused seek to Out
- **THEN** both kinds retire staged work and cancel owned state without activation independently of rendering, while the app itself remains running

### Requirement: Independent mixed fail-open cleanup and honest degradation

Every admitted kind SHALL keep its own original cleanup token, address and five-wall-second deadline. One kind's unverified ending SHALL end only that kind's replay ownership/muting and SHALL NOT prevent other kinds' control or cleanup. Shared playback SHALL report failure and per-kind cleanup facts without silently dropping tracks, false resync or indefinite waiting; replay-admission quarantine SHALL remain separate from live muting.

#### Scenario: Only one cleanup fails
- **WHEN** one kind's cleanup receipt is late or absent while another kind completes cleanup on time
- **THEN** the confirmed kind completes independently, the failing kind returns live input by its original deadline, and the transport reports the actual degraded cleanup result
- **AND** runtime-owned mouse/hand holds cancel without click when cancellation applies, without claiming rollback of unverified application state

#### Scenario: Both kinds fail or an interruption retires authority
- **WHEN** two-kind cleanup meets focus loss, hash retirement, navigation, lane loss, live input or caller abort with on-time, late or absent receipts for either or both kinds
- **THEN** each unverified ending frees only its own slots/ownership/muting by its own original deadline and late replies cannot cancel fresh live input or reset the other kind
- **AND** every asserted case requires the named ending to have actually started and completed or failed for its specified reason

#### Scenario: Verified live barriers finish separately
- **WHEN** verified release awaits fresh hand capture but mouse has already passed its app-scoped neutral barrier, or the reverse
- **THEN** each kind follows its existing independent live-resync rule while aggregate state names outstanding work without blocking restored live input of the other kind
