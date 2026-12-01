# Spec Delta

## MODIFIED Requirements

### Requirement: Bounded fresh geometry only
The path SHALL hold at most one frame in flight and one newest pending frame. Results SHALL pass finite-value, size, index and identity checks. Compensated mesh SHALL obey one shared 500-ms hard source-age and 20-mm hard residual policy, with bounded hysteresis. Retired epochs/revisions, changed identity, empty/no-hand input and disposal SHALL invalidate mesh immediately. Negotiated configuration generations SHALL fence results and cached topology.

#### Scenario: Late or malformed result
- **WHEN** a result exceeds the shared hard source-age bound, is oversized or invalid, or belongs to another pose epoch
- **THEN** it is discarded, skeleton visibility remains governed by appearance settings and status identifies the unavailable mesh

#### Scenario: Retired configuration
- **WHEN** a result or cached topology belongs to a configuration retired by a newer requested generation
- **THEN** it cannot be displayed or counted as drawing the new generation, even if its pose association and topology label otherwise match

#### Scenario: Fast rigid hand motion
- **WHEN** a valid delayed result differs from the current skeleton by wrist translation and rotation but has a plausible articulation residual
- **THEN** raw displacement alone does not discard it and the surface follows the current wrist every render frame

#### Scenario: Unsafe articulation or degenerate anchor
- **WHEN** the source-to-current anchor cannot be established safely or the post-compensation joint residual exceeds the shared hard tolerance
- **THEN** mesh is not drawn rather than displaying detached skin, inventing observation confidence or changing skeleton joints

#### Scenario: Paused processor or page
- **WHEN** no replacement result arrives within the hard source-age bound
- **THEN** previous geometry and drawing-generation evidence expire without refreshing age from render or dispatch activity

### Requirement: Current-pose mesh compensation
Between processor results standard mesh drawing SHALL re-anchor the last valid surface to the current final sampled skeleton every render frame, including wrist translation and orientation. Source geometry and skeleton input SHALL remain unchanged. Normals SHALL follow the same rotation, compensation SHALL not accumulate across frames, and pose fitting age SHALL remain distinct from current rigid anchoring.

#### Scenario: Translation and rotation between replies
- **WHEN** the hand translates and rotates through several renders before another result arrives
- **THEN** the mesh follows the current wrist using the original associated pose, without cumulative drift or a mesh-derived interaction pose

#### Scenario: Same source in Hands and managed app
- **WHEN** both consumers process equivalent final poses, profile generations and delayed results
- **THEN** they use the same runtime-owned retention, compensation, hysteresis and validity policy without viewport-specific overrides

#### Scenario: Delayed motion acceptance
- **WHEN** an isolated realistic-latency processor is exercised with still, normal and fast translation/rotation plus articulation fixtures
- **THEN** before/after reporting includes mesh-unavailable render fraction split by age and residual, processor omissions distinguished from client drops, visible source-age and residual percentiles, render cadence, a fast-motion target well below five percent unavailability, and honest visual attachment limitations

### Requirement: Per-hand held mesh between results
The SDK mesh client SHALL keep each hand's latest valid surface with its source pose and compensate it to the current skeleton every render within the shared hard age and residual bounds. A valid result omitting a hand SHALL NOT itself clear that hand's surface or cached topology. A failed or malformed exchange, retired configuration or revision, wrong identity, unsafe anchor, coasting/lost hand or disposal SHALL clear related retained geometry and hysteresis immediately.

#### Scenario: Processor skips repeated samples
- **WHEN** a processor answers renders that repeat the same provider sample with no mesh for a hand
- **THEN** the hand keeps its safe compensated mesh without refreshing its source age, until the shared retention policy expires it

#### Scenario: Omission cannot renew stale geometry
- **WHEN** successive valid results omit a still-present hand beyond the retained surface's hard source-age bound
- **THEN** that hand falls back to the skeleton and repeated omission cannot refresh age or drawing-generation evidence

## ADDED Requirements

### Requirement: Bounded mesh visibility hysteresis
Standard mesh drawing SHALL use one per-hand hysteresis policy in managed apps and Hands. A single soft-limit excursion SHALL NOT drop an already-visible safe mesh. Persistent excursions SHALL fall back within 75 ms; return SHALL require current valid geometry aged at most 400 ms with residual at most 15 mm. Grace SHALL never bypass hard age, residual, identity, observation-support or generation checks, or reuse a frozen transform.

#### Scenario: Brief threshold excursion
- **WHEN** a visible hand has one late or slightly over-soft-residual render within hard safety bounds, followed by a valid render
- **THEN** its mesh stays visible with current-pose compensation and original source age

#### Scenario: Persistent excursion and recovery
- **WHEN** soft-limit excursions persist through the grace allowance and later a current valid fit arrives inside recovery limits
- **THEN** mesh first falls back and then returns cleanly, without oscillating at the dropout threshold or resurrecting retired geometry

#### Scenario: Unsafe input during grace
- **WHEN** a hand changes handedness or identity, loses supported palm anchors, becomes coasting/lost, has degenerate/nonfinite geometry, changes epoch or generation, exceeds a hard limit, or the client closes
- **THEN** grace ends immediately and no retained surface can survive that invalidation
