# Spec Delta

## ADDED Requirements

### Requirement: Explicit standalone bone stabilization
An explicitly invoked capture-only stabilizer SHALL process one provider hand with immutable input and explicit per-hand state. It SHALL preserve scores, identity and clocks, return finite corrected joints with diagnostics or explicit unavailability, and require no device or model. It SHALL NOT activate live correction, impose joint limits, fit an articulated model, smooth general coordinates or predict display-time poses.

#### Scenario: Pure repeated invocation
- **WHEN** identical frozen raw input and previous state are processed twice
- **THEN** results and next state are identical and neither caller-owned object changes

#### Scenario: Existing application path
- **WHEN** an application does not explicitly invoke the standalone stabilizer
- **THEN** its input, SDK filtering, native signals, gestures, recordings and mesh behavior remain unchanged

### Requirement: Direction-preserving finger segments and provider roots
Available stabilized poses SHALL preserve the capture wrist and healthy measured roots exactly, retaining provider palm geometry and thumb-root articulation. The fifteen learned finger segments SHALL have fixed active lengths and preserve gated measured directions. The five wrist-to-root spokes SHALL remain explicitly unstabilized. Displacement and length-update bounds SHALL be diagnosed without asserting unchanged fingertips.

#### Scenario: Fully supported finger
- **WHEN** a supported finger has three valid directions and learned active lengths
- **THEN** outward reconstruction starts at its exact provider root, every segment matches its active length within numerical tolerance and the tip displacement equals the sum of the three directed length changes

#### Scenario: Root and fingertip constraints conflict
- **WHEN** replacing measured lengths changes the forward-chain tip position
- **THEN** diagnostics expose tip, midpoint and aperture displacement rather than pinning the tip, translating the palm or silently violating exact lengths

#### Scenario: Whole-hand bone report
- **WHEN** bone variation is summarized
- **THEN** the original twenty edges and separate fifteen-segment and five-spoke subsets are reported without claiming that the whole palm has fixed lengths

### Requirement: Persistent robust segment calibration
Each hand's segment lengths SHALL learn independently from admitted supported raw endpoint pairs, with bounded persistent windows, robust central estimates, diagnosed bounded updates and cooldown. Held, nonfinite, zero-score and rejected observations SHALL have no learning influence. Mature shrink SHALL require persistent improved-quality evidence and protected longer-view checks, retaining its original authorization across bounded continuation steps.

#### Scenario: Partial reliable hand
- **WHEN** some fingers provide sufficient stable endpoint evidence while another finger is unsupported
- **THEN** the supported dimensions can learn without requiring a fully supported hand or importing model proportions

#### Scenario: Noisy or corrupt length observations
- **WHEN** brief faults, unsupported garbage or an upper noise tail enters the raw stream
- **THEN** those samples cannot independently authorize an active-length update and lengths remain unchanged between diagnosed events

#### Scenario: Multi-step re-estimation
- **WHEN** a persistent authorized target requires more than one bounded update
- **THEN** fresh evidence and cooldown remain necessary while the original shrink baseline and pending target survive without a new quality-gain requirement or final-step deadband lockup

#### Scenario: Accepted anatomy event
- **WHEN** a length changes
- **THEN** its bone, capture time, revision, old, target and new length, inlier span/count and evidence quality are inspectable independently of acquisition support time

### Requirement: Local outlier gating without whole-hand speed rejection
The stabilizer SHALL gate unsupported, nonfinite and neighbour-inconsistent isolated jumps before learning or reconstructing directions. Reliable coherent rigid hand motion SHALL remain eligible regardless of absolute speed. Rejected positive-score evidence SHALL preserve its score and remain distinct from accepted support. Persistent geometrically consistent articulation SHALL be able to recover from a hold without prediction lockout.

#### Scenario: Finite zero-score garbage
- **WHEN** one unsupported joint changes from clean coordinates to an arbitrary finite garbage point
- **THEN** the stabilizer's geometry and calibration remain independent of that garbage and the original score remains unchanged

#### Scenario: Nonfinite standalone input
- **WHEN** a joint is nonfinite at the standalone boundary
- **THEN** it is treated as unsupported with unknown raw residual rather than weakening the finite-joint capture contract

#### Scenario: Isolated jump and rigid motion
- **WHEN** equivalent displacement affects either one joint with stable neighbours or the whole supported rigid hand
- **THEN** the isolated inconsistency is gated while coherent hand motion passes without a global speed cap

#### Scenario: Plausible sustained articulation
- **WHEN** previously rejected positive-score observations persist with valid incident geometry
- **THEN** bounded persistence can restore admission without changing acquisition scores or admitting zero-score points

### Requirement: Palm-local holding and bounded availability
Held guides SHALL retain their last accepted palm-local positions or directions and original support references, following currently supported palm motion without velocity extrapolation. Each joint's original grace deadline SHALL remain independent and at most 400 ms. Missing history, expired required support or an unsupported capture wrist SHALL yield explicit unavailability rather than fabricated evidence or a changed wrist.

#### Scenario: Finger loss during palm motion
- **WHEN** a joint loses support while the palm translates and rotates reliably
- **THEN** its held guide follows the current palm, its observation age increases and it cannot refresh calibration or support time

#### Scenario: Staggered loss and expiry
- **WHEN** finger support is lost before palm support
- **THEN** later palm loss cannot restart the finger deadline and no expired pose is reused

#### Scenario: Wrist cannot be replaced
- **WHEN** the current wrist is unsupported, nonfinite or diagnosed as an isolated corrupt anchor
- **THEN** output is unavailable instead of replacing the wrist or shifting the remaining hand to match it

### Requirement: Independent state and compatible correction provenance
State SHALL reset on hand identity, side, source, epoch and geometry changes and bounded support loss. Stale captures SHALL NOT advance it. Available joints SHALL distinguish exact current observations, corrections and historical holds, with finite-raw residuals or explicit unknowns. Capture conversion SHALL preserve tokens and wrist and map into existing unchanged, constrained, inferred and held provenance without supplying a complete temporal plugin.

#### Scenario: Numeric identity reused
- **WHEN** an existing numeric hand ID arrives under a new source, epoch, side or geometry context
- **THEN** old calibration, palm orientation, support references and pending updates are not reused

#### Scenario: Duplicate capture
- **WHEN** capture time repeats or moves backwards
- **THEN** it cannot advance learning, support age, motion state or a hold deadline

#### Scenario: Held dependency in a supported descendant
- **WHEN** a current supported joint's reconstructed position depends on an earlier held guide
- **THEN** output identifies that inferred dependency separately from its unchanged provider acquisition score and does not present it as a new independent observation

#### Scenario: Checked capture conversion
- **WHEN** a fully finite available standalone result is converted into the published correction capture output
- **THEN** existing output validation accepts matching identity, unchanged wrist and genuine historical held references without enabling process or sample callbacks

### Requirement: SDK-relative stabilization experiment evidence
The offline benchmark SHALL compare raw, unchanged SDK defaults, standalone stabilization and stabilization followed by SDK defaults on both existing recordings and identical fault schedules. Reports SHALL retain coverage and all failures against predeclared distance, jitter, variation, angle, fault, pinch and cost targets. Provider-reference distance SHALL NOT be described as physical accuracy or display-distance error as time latency.

#### Scenario: Matched clean and injected replays
- **WHEN** either fixture runs through the four primary columns
- **THEN** results identify revisions, settings, hashes, schedules, raw-denominator coverage, all/still capture RMS and P95, display error, still jitter, per-bone variation, angle jumps, fault peaks/recovery and elapsed cost

#### Scenario: Corrected support cannot hide distance
- **WHEN** the stabilizer holds or rejects a provider-supported joint
- **THEN** original supported finite reference coordinates remain eligible for distance scoring and any unavailable output remains missing coverage rather than zero error

#### Scenario: Revision-aware length evidence
- **WHEN** a bone update or SDK coordinate filter changes a measured length
- **THEN** reports distinguish unchanged-revision standalone exactness, update-spanning variation, uncorrected palm spokes and SDK-composed variation

#### Scenario: Failed experimental target
- **WHEN** either recording misses a declared acceptance threshold
- **THEN** the failed cells and known limitations remain published without relaxing thresholds, suppressing fixtures or promoting the kernel to a live-ready correction plugin
