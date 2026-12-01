# Spec Delta

## MODIFIED Requirements

### Requirement: Bounded fresh geometry only
The path SHALL hold at most one frame in flight and one newest pending frame. New results SHALL pass finite-value, size, index, identity, generation and shared source-age admission checks. Fit age and articulation residual SHALL remain observable without expiring an already validated tracked-hand visual. Retired sessions/configurations, replaced identity, sampled-hand loss and disposal SHALL invalidate related geometry and topology.

#### Scenario: Late or malformed result
- **WHEN** a result exceeds the shared source-age admission bound, is oversized or invalid, or belongs to another pose epoch
- **THEN** it is discarded without replacing the last validated tracked-hand surface, skeleton visibility remains governed by appearance settings and status identifies the rejected result

#### Scenario: Retired configuration
- **WHEN** a result or cached topology belongs to a configuration retired by a newer requested generation
- **THEN** it cannot be displayed or counted as drawing the new generation, even if its pose association and topology label otherwise match

#### Scenario: Fast rigid hand motion
- **WHEN** a valid delayed result differs from the current skeleton by wrist translation and rotation but has a plausible articulation residual
- **THEN** raw displacement alone does not discard it and the surface follows the current wrist every render frame

#### Scenario: Unsafe articulation or degenerate anchor
- **WHEN** articulation differs substantially from a held fit or the current palm cannot supply a stable new orientation while the skeleton still displays that hand
- **THEN** the last validated surface remains visible using finite current-wrist placement and the last valid orientation as needed, with held-fit limitations reported rather than invented observation confidence or altered skeleton joints

#### Scenario: Paused processor or page
- **WHEN** no replacement result arrives within the source-age admission bound
- **THEN** the last validated surface remains available while its sampled hand remains visible, and original fit age and fresh-result evidence are not renewed by rendering or dispatch

### Requirement: Per-hand held mesh between results
The SDK SHALL retain each hand's last validated surface throughout that sampled skeleton's visible lifetime after its first valid fit. Missing, late, empty or rejected results, temporary support loss and transient exchange failures SHALL NOT create mesh gaps. Actual hand loss, identity replacement, explicit layer/session/configuration retirement and disposal SHALL clear related output. Held drawing SHALL NOT refresh fit age or observation support.

#### Scenario: Processor skips repeated samples
- **WHEN** a processor answers renders that repeat the same provider sample with no mesh for a hand
- **THEN** the hand keeps its compensated mesh without refreshing its source age for as long as that sampled hand remains visible

#### Scenario: Omission cannot renew stale geometry
- **WHEN** successive valid results omit a still-present hand beyond the retained surface's former display source-age bound
- **THEN** the hand retains its last validated visual, while original fit age continues increasing and no new fit or applied-generation evidence is fabricated

#### Scenario: Partial acquisition omission
- **WHEN** a capture omits one hand but the SDK still samples its grace-held skeleton alongside another tracked hand
- **THEN** both previously fitted hands retain their mesh until their respective sampled skeletons disappear or are explicitly retired

#### Scenario: Transient exchange failure
- **WHEN** a tracked hand has a validated surface and one exchange times out, fails transport or contains malformed output without retiring the layer
- **THEN** the failed exchange cannot erase that surface, publish its invalid geometry or retire an unaffected companion hand

#### Scenario: Real loss and retired reply
- **WHEN** the sampled hand disappears or its identity, side, epoch or configuration is replaced
- **THEN** its held mesh and topology retire, and an old reply cannot revive them or claim the replacement configuration is drawing

### Requirement: Bounded mesh visibility hysteresis
Standard mesh drawing SHALL share a tracked-hand lifetime policy in managed apps and Hands. A visible validated surface SHALL NOT oscillate due to fit-age, residual, confidence or inference-cadence gates while its sampled skeleton remains visible. Finite placement and identity/configuration fences SHALL remain enforced. Missing fresh fits SHALL remain distinguishable from missing visuals, without extending skeleton loss grace or claiming fresh support.

#### Scenario: Brief threshold excursion
- **WHEN** a visible hand has one late or over-soft-residual render followed by a newer fit
- **THEN** its mesh stays visible with current-pose placement and original source age until the newer fit replaces it

#### Scenario: Persistent excursion and recovery
- **WHEN** old fit-age or residual thresholds remain exceeded while the same sampled skeleton continues and a valid replacement later arrives
- **THEN** the last validated surface stays visible throughout, replacement occurs without a missing render and held-fit limitations remain observable

#### Scenario: Unsafe input during grace
- **WHEN** a hand changes handedness or identity, its epoch or configuration retires, its sampled skeleton expires or the client closes
- **THEN** retained geometry clears immediately and neither visibility holding nor a late reply resurrects it

#### Scenario: Temporary anchor support loss
- **WHEN** the skeleton remains visible with finite joints but current anchor support is weak or its palm frame is temporarily degenerate
- **THEN** retained skin stays finite and visible using its last valid orientation with current wrist translation, without refreshing support or extending the skeleton's lifetime

### Requirement: Current-pose mesh compensation
Between processor results standard mesh drawing SHALL place the last validated surface at the current final sampled skeleton every render frame, using current wrist translation and available stable orientation. Source geometry and skeleton input SHALL remain unchanged. Normals SHALL follow the same rotation, compensation SHALL not accumulate across frames, and fit age SHALL remain distinct from current placement.

#### Scenario: Translation and rotation between replies
- **WHEN** the hand translates and rotates through several renders before another result arrives
- **THEN** the mesh follows the current wrist using the original associated pose, without cumulative drift or a mesh-derived interaction pose

#### Scenario: Same source in Hands and managed app
- **WHEN** both consumers process equivalent final poses, profile generations and delayed results
- **THEN** they use the same runtime-owned retention, compensation and lifetime policy without viewport-specific overrides

#### Scenario: Delayed motion acceptance
- **WHEN** both installed processor paths are exercised in real Hands and a managed app before and after the correction
- **THEN** reporting includes exact branch-attributed per-hand render logs, tracked post-first-fit missing-frame counts, fit age, residual, processor omissions and rendering cadence, with zero missing mesh renders while the same sampled hand stays visible and honest held-articulation limitations

## ADDED Requirements

### Requirement: Opt-in mesh visibility diagnostics
Explicitly enabled bounded diagnostics SHALL distinguish sampled skeleton presence, processor supply, result acceptance, retained fit state and actual mesh drawing per hand-render, with exact omission or retirement reasons. Diagnostics SHALL be off by default and SHALL NOT record authorization secrets, private paths or raw joint coordinates.

#### Scenario: Trace a mesh-only gap
- **WHEN** diagnostics record a render with a visible sampled skeleton but no mesh after a valid first fit
- **THEN** the record identifies the responsible decision or lifecycle event rather than inferring a reason solely from age or residual

#### Scenario: Held geometry is drawn
- **WHEN** a tracked hand renders a retained surface without a fresh inference result
- **THEN** diagnostics distinguish actual drawing from fresh fit availability and preserve original source age

#### Scenario: Diagnostics disabled or bounded
- **WHEN** diagnostics are disabled or an enabled recording reaches its capacity
- **THEN** disabled recording creates no per-frame log, enabled storage stays bounded and neither case blocks hand input or rendering
