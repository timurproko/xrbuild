# Recorded input delta

## ADDED Requirements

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
- **WHEN** the current backend is asked to play both supported mouse and hands tracks
- **THEN** preflight refuses mixed transport before changing ownership, while unsupported stored tracks remain honestly reported

### Requirement: Negotiated managed hand sampling frontier

Managed consumers SHALL optionally negotiate a per-kind next-unconsumed input frontier through additive request fields without changing capability version. Hand sampling SHALL advance monotonically no farther than that frontier or Out, freezing during Pause/reconstruction. Absent frontiers SHALL preserve ordinary gap aging. Older consumers and standalone Hands behavior SHALL remain unchanged; strict event-frontier validation SHALL not be weakened.

#### Scenario: Transport jitter after the first observation
- **WHEN** offset 0 is consumed, the next hand observation is at 16, and sampling would otherwise advance to 32 before it arrives
- **THEN** sampling clamps at 16 and the correctly ordered observation can be consumed without an event-frontier error or dropped input

#### Scenario: Older consumer or event-free tail
- **WHEN** a consumer did not negotiate frontiers, or no next observation is known
- **THEN** older request shapes are preserved, and a managed hand gap ages normally rather than holding a cached pose indefinitely

### Requirement: Managed hand discontinuity and silent reconstruction

Managed hands SHALL use shared cancellation and contact re-arm semantics on adoption, seek/range and return to live. Seek SHALL silently process the causal one-second prefix, bounded to 2,000 observations and five wall seconds, without historical actions or mesh dispatch. Pause SHALL freeze continuous hand state/input time; Stop, Out and failure SHALL cancel runtime-owned holds independently of rendering without activation or app-state rewind.

#### Scenario: Seek into an existing contact
- **WHEN** reconstruction and the first visible pose describe a pinched/grabbed hand, an overlapped volume or a penetrating/modal poke
- **THEN** no historical start, press, click or activation occurs and hidden history or repeated captures cannot arm it
- **AND** only later visible neutral/full-exit/front-side-retraction evidence followed by eligible new contact restores ordinary interaction

#### Scenario: Pause and paused seek
- **WHEN** a target pauses for a minute and seeks while paused
- **THEN** hand time, drawing, mesh and continuous hold do not age or create new interactions, the acknowledged preview stays paused, and later Stop cancels its holds

### Requirement: Managed hands share bounded fail-open cleanup

Every managed hand cleanup SHALL use the shared native lane's original token/address/deadline and sole terminal operation. Any unverified ending or deadline expiry SHALL free both slots, end replay ownership and clear replay muting unconditionally within five wall seconds, even after caller loss. Cleanup SHALL report unverified state rather than assert app rollback; late receipts SHALL have no effects. Runtime-owned holds SHALL not remain stuck after applied cancellation.

#### Scenario: Every interruption and receipt timing
- **WHEN** hand cleanup during Pause, seek/range, Stop/Out or takeover meets focus loss, hash retirement, navigation, lane loss, live observations or caller abort with on-time, late or absent receipts
- **THEN** the shared interruption/receipt matrix proves every unverified ending releases replay ownership/muting by its original deadline and fresh live observations can reach the app
- **AND** an on-time verified Pause can retain frozen continuous replay state until resume/release

#### Scenario: Release caller already disappeared
- **WHEN** the caller aborts or retires while cleanup is pending and no further release request can arrive
- **THEN** cleanup termination remains bounded independently of that caller, old replay callbacks cannot restore ownership, and a responsive runtime clears replay-owned pinch/grab/drag without activation

### Requirement: Fresh live hands after managed replay

Verified release SHALL discard muted observations and require a newer source sequence with post-release capture and existing 250-ms freshness/uncertainty checks; paused release SHALL additionally require post-Resume capture. Unverified cleanup SHALL still end replay muting unconditionally. Live discontinuity barriers SHALL prevent stale poses and inherited activation, without starting/stopping acquisition or choosing a fallback device.

#### Scenario: Muted data and reconnect seeds
- **WHEN** recent muted observations or reconnect seeds arrive after release
- **THEN** they cannot restore a cached replay/live pose or supply the fresh-capture barrier, while a later valid publication can resume normal live input

#### Scenario: Release while target remains paused
- **WHEN** replay releases while the app is paused and provider observations continue
- **THEN** replay-owned drawing/holds are cleared without unpausing the app and Resume requires a new qualifying capture rather than a paused cached hand
