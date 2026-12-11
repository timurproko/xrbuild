# Spec Delta

## ADDED Requirements

### Requirement: Managed recorded hand tracks retain current processing

An admitted managed hand track SHALL enter before existing correction/geometry and use the running app's current profile, supported run-only overrides, native gesture policy, filters, interaction and final sampled mesh once. Recorded settings SHALL NOT become authority. Named presets SHALL remain locked. Hand-disabled status SHALL affect a supported recorded hand track, not impose Hand on a mouse/keyboard-only app.

#### Scenario: Current profile differs from capture
- **WHEN** a managed app admits raw hand input under nonidentity current adjustments and correction
- **THEN** its current processing applies once without loading recorded profiles, changing saved presets or rewriting the clip

#### Scenario: Digital-only app or clip
- **WHEN** a managed replay set contains mouse/keyboard but no admitted hand track
- **THEN** no tracker, hand preset readiness or hand-only source gate is required and existing unadmitted hand state is not reset

#### Scenario: Supported hand track disabled
- **WHEN** the current app supports the recorded hand schema but its effective Hand input is disabled
- **THEN** the shared atomic track-set policy refuses it rather than silently dropping that supported track or turning on Hand

### Requirement: Managed hand time and reconstruction use shared hand policy

Managed hands SHALL use the shared mapped input time and hand-specific bounded causal warm-up, not a live historical-clock mapper or digital checkpoint algorithm. Hand Pause SHALL preserve its frozen drawing/hold under the common paused protocol. Seek SHALL NOT claim whole-history equivalence or app-state rewind; exact comparisons SHALL play the selected In/Out range through continuously.

#### Scenario: Hand seek inside a mixed clip
- **WHEN** a mixed clip seeks to a new position
- **THEN** hand processing uses only its accepted one-second causal warm-up and bounds, while digital tracks use their own state reconstruction and all complete under the same timeline barrier

#### Scenario: Paused hand versus digital controls
- **WHEN** a mixed clip pauses while hand and keyboard/button holds exist
- **THEN** the hand uses its shared continuous paused policy without capture/support-age advancement while leased digital controls neutralize separately

#### Scenario: Optional mesh response arrives late
- **WHEN** a mesh result exceeds wall delivery-age bounds while the hand input clock is frozen
- **THEN** freezing input does not make the result fresh or permit a retired source association

### Requirement: Managed hand reset and contact re-arm stay shared

Hand source/timeline discontinuities SHALL cancel old owned holds without click and clear temporal/support/correction/mesh associations through the shared hand reset. Hand gesture/contact activation SHALL use the same visible re-arm evidence and oracle as Hands, including recorded-to-live return. Warm-up, missing/stale input, repeated samples and elapsed time SHALL NOT substitute for valid evidence. Unadmitted digital input SHALL remain unaffected.

#### Scenario: Initial volume or poke overlap
- **WHEN** an admitted managed hand first appears already in a volume or touching, penetrating or behind a modal poke surface after adoption, seek/range reset or live return
- **THEN** the shared contact barrier prevents activation until its valid visible exit/front-side-retraction and later eligible activation conditions are met

#### Scenario: Lost history and reused ID
- **WHEN** a prior hand disappears, a sample repeats or a new hand reuses a numeric ID
- **THEN** it cannot inherit armed state, support/anatomy or held mesh and cannot re-arm from fake empty or hidden warm-up evidence

#### Scenario: Ordinary later interaction
- **WHEN** valid new visible evidence satisfies the shared hand re-arm rule and a later normal gesture/contact begins
- **THEN** ordinary app interaction works without permanent contact disable, private adapter semantics or replaying historical actions

### Requirement: Managed hand realtime return remains fresh and optional-mesh-safe

Recorded hand release SHALL discard muted pending packets and require the shared new-publication sequence/time/freshness fence, including a post-Resume capture when Pause persists. Missing live hands SHALL not restore a cached pose or start hardware. Source/seek/document changes SHALL fence old mesh/topology/results. Optional mesh failure SHALL not block skeleton input or affect digital tracks.

#### Scenario: Provider publishes during replay then stalls
- **WHEN** hand replay ends after live hand packets were muted and no eligible post-fence capture arrives
- **THEN** the app keeps running without a restored cached skeleton, provider substitution or device auto-start, while unrelated input follows its own policy

#### Scenario: Fresh empty hand publication
- **WHEN** the unpaused adapter receives a valid post-fence live publication containing no hands
- **THEN** it accepts actual empty input without fabricating detection or applying digital idle semantics to hand freshness

#### Scenario: Mesh result for retired hand
- **WHEN** a delayed mesh/topology reply belongs to a prior hand source, seek or document despite reused numeric IDs
- **THEN** it cannot draw or refresh evidence for the replacement hand, and skeleton/digital input stays independent of optional output
