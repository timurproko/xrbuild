# Hand input refinement hardening delta

## MODIFIED Requirements

### Requirement: Causal robust skeleton fitting
Refinement SHALL fit current measurements robustly under anatomical constraints using provider scores, estimated scalar noise, current geometric consistency, tracking prediction and support age. It SHALL use bounded causal motion prediction and age-weakened priors without future frames or a delay buffer. Prediction disagreement SHALL NOT alone disqualify recovery evidence. Unsupported coordinates SHALL NOT become trusted measurements.

#### Scenario: Confident fingertip teleport
- **WHEN** a fingertip teleports for one capture while its neighbors and palm remain coherent
- **THEN** its geometric inconsistency reduces its influence and the corrected pose retains exact bone lengths

#### Scenario: Garbage unsupported coordinate
- **WHEN** a joint has zero score and arbitrary coordinates while other joints support the hand
- **THEN** those arbitrary coordinates have no fitting or calibration influence and do not refresh that joint's support time

#### Scenario: Fast coherent motion
- **WHEN** a fully supported hand translates, rotates or articulates quickly with coherent bone lengths
- **THEN** the library tracks current motion without treating the whole movement as isolated joint corruption or adding a frame buffer

### Requirement: Switchable aligned shape consistency
Refinement SHALL name its switchable previous local-configuration penalty articulation continuity, retaining shape consistency as a deprecated option alias. It SHALL remain distinct from the independently switchable predicted-pose prior, weaken as support ages, and never penalize rigid palm motion or pull toward typical articulation. On/off comparisons SHALL measure articulation error and lag; the term SHALL NOT be described as stabilizing fixed dimensions.

#### Scenario: Rigid motion preserves shape
- **WHEN** an unchanged articulation undergoes a supported rigid turn and translation
- **THEN** the articulation-continuity term does not resist that motion

#### Scenario: Independent prior ablation
- **WHEN** articulation continuity or the predicted-pose prior is disabled independently
- **THEN** the disabled term has no fitting influence while exact bone lengths and provider evidence remain unchanged

#### Scenario: Compatibility alias
- **WHEN** a caller uses either the legacy option or the new articulation-continuity option alone
- **THEN** equivalent settings produce equivalent fits and the documented precedence resolves supplying both

#### Scenario: Continuity ablation
- **WHEN** clean fast articulation, reversal and stop traces run with continuity enabled and disabled
- **THEN** capture-time lag and overshoot are reported independently of bone-length exactness and whole-hand motion

## ADDED Requirements

### Requirement: Recovery independent of tracking rejection
When reliable current geometry persistently disagrees with the accepted prediction, capture refinement SHALL compare normal tracking with a measurement-initialized recovery using weaker temporal regularization. Both candidates SHALL use the same current eligible measurements and measurement-based score for selection. Prediction disagreement alone SHALL NOT exclude recovery evidence. Output SHALL remain finite and anatomically feasible.

#### Scenario: Wrong accepted finger followed by clean observations
- **WHEN** a valid but incorrect accepted finger pose is followed by fully supported exact-model observations
- **THEN** the affected joints recover within 2 mm of the clean geometry within 100 ms, without discarding the unaffected fingers' state

#### Scenario: Wrong palm and several wrong fingers
- **WHEN** reliable current anchors and finger geometry disagree with the previous accepted whole-hand configuration
- **THEN** current geometry can initialize and win a whole-hand recovery without relearning anatomy

#### Scenario: Isolated jump versus coherent rigid motion
- **WHEN** equivalent large displacements affect either one joint or the entire coherent hand
- **THEN** the isolated jump is treated as local inconsistency while coherent motion remains eligible to move the palm and hand

### Requirement: Selective recovery resets stale motion
Recovery SHALL reinitialize only affected fingers when palm support is reliable and disagreement is local. Accepted recovery SHALL clear stale velocity for recovered parameters without resetting unrelated identity, accepted anatomy or support history. Whole-hand recovery SHALL clear stale rigid and affected articulation velocities.

#### Scenario: Finger recovery with stale velocity
- **WHEN** one finger recovers while other fingers and the palm remain correctly tracked
- **THEN** that finger's old velocity cannot pull the next capture back toward the wrong pose and unaffected motion history is retained

### Requirement: Unsupported articulation follows the supported palm
Within its existing grace deadline, an unsupported articulation SHALL retain its last accepted supported local angles and move through the current supported palm transform. Unsupported angular velocity SHALL decay with elapsed capture time, not frame count, and SHALL NOT move held articulation indefinitely. Loss SHALL NOT refresh accepted-support time or extend a deadline. Unknown support time SHALL remain unknown.

#### Scenario: Finger missing during rigid palm motion
- **WHEN** finger measurements disappear while supported palm anchors translate and rotate
- **THEN** the missing articulation's local angles remain held, world joints follow the palm, velocity decays and observation age increases

#### Scenario: Staggered support loss
- **WHEN** a finger loses support before the palm loses support
- **THEN** later palm loss cannot restart that finger's grace deadline and no pose is reused beyond whole-hand expiry

#### Scenario: Irregular capture cadence
- **WHEN** equal elapsed unsupported time is split into different capture intervals with dropped samples
- **THEN** angular decay, support age and grace expiry agree within numerical tolerance rather than depending on frame count

### Requirement: Monotonic bounded solver outcomes
Refinement SHALL accept a tentative solver update only when it is finite, feasible and improves the actual objective; otherwise it SHALL retain the accepted state and increase damping. Exhausting a bounded solver work allowance SHALL return the best accepted valid pose with explicit budget-exhausted status and termination diagnostics, not imply runtime failure or return uncorrected input.

#### Scenario: Rejected tentative update
- **WHEN** a tentative numerical step worsens the objective or cannot produce a finite feasible candidate
- **THEN** the prior accepted pose remains unchanged, rejection is diagnosed and damping increases within bounded retries

#### Scenario: Budget exhausted after an accepted step
- **WHEN** the solver reaches its work limit before convergence
- **THEN** it returns the lowest-cost accepted pose, exact active bone lengths, finite coordinates and a budget-exhausted status distinct from convergence

#### Scenario: No iterative work available
- **WHEN** a supported capture is processed with a zero iterative-work allowance
- **THEN** the valid initial accepted candidate is returned with explicit budget exhaustion rather than an unreliable raw-pose substitution

### Requirement: Insufficient support is not solver failure
An available result lacking sufficient current measurements SHALL explicitly identify held or predicted output and insufficient-measurement status separately from budget exhaustion. Cold insufficient support SHALL return labeled unavailability; existing support loss and grace expiry SHALL remain bounded. Invalid input and runtime exceptions SHALL NOT be relabeled as successful measurement-supported fits.

#### Scenario: Warm unsupported capture
- **WHEN** current measurements cannot support a fit but a previously supported pose remains within grace
- **THEN** the result identifies insufficient measurements, holds supported history without refreshing its age and does not masquerade as converged observation support

#### Scenario: Cold or expired unsupported capture
- **WHEN** no reusable supported history exists or its original grace deadline has expired
- **THEN** output is unavailable with an explicit reason and no reusable expired pose

### Requirement: Interpretable per-joint refinement evidence
Each available refined joint SHALL expose separate provider score, positive scalar estimated noise in metres, geometric consistency flags, robust influence weight and nullable elapsed time since last accepted support. Scores SHALL retain provider meaning. Robust weight and fit residual SHALL NOT be presented as observation confidence; a fitted joint SHALL remain distinguishable from measurement-supported evidence.

#### Scenario: High score but inconsistent geometry
- **WHEN** a high-score joint has a geometrically inconsistent jump
- **THEN** diagnostics preserve its score, identify geometric rejection separately and do not refresh support from its fitted position

#### Scenario: Invalid or missing measurement
- **WHEN** a measurement is missing, nonfinite or zero-score
- **THEN** it contributes no measurement term, its arbitrary coordinates cannot influence the fit and its accepted-support age is not reset

### Requirement: Noise-normalized robust measurements
Refinement SHALL normalize each eligible joint's residual by a bounded causal scalar noise estimate before robust loss. Noise estimation SHALL use accepted supported history, exclude invalid/rejected data and avoid learning coherent rigid motion as noise. A fixed 8 mm robust-knee baseline SHALL remain available for identical-input comparison. Full covariance SHALL NOT be required.

#### Scenario: Distinct joint noise scales
- **WHEN** supported joints have reproducibly different injected noise levels
- **THEN** their scalar estimates and normalized residuals reflect that difference with finite bounds and interpretable robust weights

#### Scenario: Fixed baseline comparison
- **WHEN** the same recording and fault schedules run in fixed and estimated-noise modes
- **THEN** both settings and results remain separately identified without altering input scores or benchmark references

### Requirement: Scale-fixed rotation and palm conditioning
Palm registration SHALL keep active anatomy scale fixed and reject insufficient or nearly collinear support without rejecting a normal planar palm. Temporal rotation errors SHALL use shortest relative rotations with angular scaling separate from translation scaling, never subtraction of Euler angles mixed with metres. Recovery SHALL NOT recalibrate accepted anatomy.

#### Scenario: Near-collinear supported anchors
- **WHEN** valid palm correspondences approach a line under small perturbations
- **THEN** the result reports insufficient orientation support and uses bounded holding or unavailability instead of an arbitrary orientation flip

#### Scenario: Planar palm at different anatomy sizes
- **WHEN** noncollinear coplanar palm correspondences undergo a proper rigid transform
- **THEN** registration remains valid at supported anatomy sizes without introducing a fitted scale

#### Scenario: Equivalent quaternion signs and rotation wrap
- **WHEN** equivalent rotations use opposite quaternion signs or cross an angular wrap boundary
- **THEN** the temporal rotation residual remains equivalent and bounded rather than introducing a discontinuity

### Requirement: Comparable capture-refinement evidence
The offline stability comparison SHALL support an explicit refiner variant, retaining immutable raw inputs, identities, scores and capture clocks. Both existing recordings and identical injected faults SHALL report before/after recovery, still jitter, display-reference lag error, bone variation, angle jumps and per-hand per-frame runtime against the unchanged SDK column. Missing coverage SHALL remain explicit; fixed lengths SHALL NOT imply physical tracking accuracy.

#### Scenario: Identical replay and fault schedules
- **WHEN** raw, SDK, original-refiner and hardened-refiner configurations run on either existing recording
- **THEN** reports identify exact revisions, settings, fixture hashes, schedules, sample coverage and all requested quality/cost metrics without mixing configurations' state

#### Scenario: Capture-only versus SDK composition
- **WHEN** a refiner is evaluated alone and before the existing SDK
- **THEN** the columns distinguish capture correction from SDK display filtering and disclose that independent SDK coordinate filtering can undo exact bones

#### Scenario: Gesture and display ownership remain separate
- **WHEN** this capture-only module is delivered
- **THEN** the report explicitly defers display prediction/smoothing, gesture-event behavior and plugin failure fallback rather than claiming those integrations are supplied
