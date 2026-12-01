# Spec Delta

## MODIFIED Requirements

### Requirement: Correction temporal ownership interface

Correction modules SHALL declare `owns-smoothing` or `pre-filter`. The former SHALL supply constrained capture smoothing and display prediction, with SDK axis smoothing/prediction skipped. The latter SHALL clean capture joints before SDK filtering/prediction, followed by fixed-length restoration. The soft callback-plus-validation allowance SHALL remain 2 ms and SHALL NOT be described as preemptive.

#### Scenario: Plugin owns temporal behavior
- **WHEN** an explicitly selected owns-smoothing module processes a capture and is sampled for display
- **THEN** its validated temporal pose is used without SDK axis filtering or prediction and without advancing capture gesture debounce on sampling

#### Scenario: Capture-only refiner
- **WHEN** the existing capture-only refiner is registered for live use
- **THEN** it is clearly experimental and declares pre-filter rather than being represented as a complete smoothing/display-prediction module

#### Scenario: Existing runtime use
- **WHEN** correction is Off or no correction has been selected
- **THEN** no correction callback or capture copy runs and existing filtering, prediction, gestures and native signals remain exactly unchanged

## ADDED Requirements

### Requirement: Shared immutable corrected ingress

Explicitly enabled correction SHALL run synchronously once per admitted capture before user size/offset and shared SDK input. It SHALL preserve complete hand identity/order/count, provider scores, native fields and clocks, retaining immutable raw input. Invalid raw hands SHALL NOT become admissible through correction. Empty/stale input SHALL retain existing clearing and grace behavior.

#### Scenario: Corrected capture with nonidentity transform
- **WHEN** a module returns a valid corrected capture under nonidentity user size/offset
- **THEN** corrected joints receive the user transform once, provider data remains unchanged and Hands and managed apps consume the same effective skeleton

#### Scenario: Repeated capture and render
- **WHEN** a capture is repeated or sampled for several renders
- **THEN** it is not processed twice and samples do not create new acquisition evidence or advance gesture debounce

#### Scenario: Complete hand set
- **WHEN** more hands arrive than standard drawing supports
- **THEN** correction retains the complete admitted set rather than silently truncating it to drawing capacity

#### Scenario: Empty or stale source
- **WHEN** hands disappear or source freshness expires
- **THEN** correction cannot resurrect old poses or extend existing support/grace deadlines

### Requirement: Fixed lengths after SDK temporal processing

Pre-filter samples SHALL preserve the module's current accepted capture bone lengths, scaled once by user size, after SDK smoothing and prediction. Restoration SHALL follow filtered bone directions without moving the sampled wrist or adding observations. Degenerate directions SHALL use a finite accepted direction, not produce nonfinite geometry.

#### Scenario: Articulating filtered hand
- **WHEN** capture orientations vary while the module's bone lengths stay fixed and SDK filters/prediction are active
- **THEN** final sampled bone lengths match those accepted lengths within floating-point tolerance and existing gesture decisions still use capture joints

#### Scenario: Coincident filtered joints
- **WHEN** a filtered bone direction has zero length
- **THEN** restoration uses a finite accepted direction and retains the required length without changing acquisition scores

### Requirement: Corrected computed gestures with held-start guards

Computed pinch/grab SHALL use corrected adjusted capture joints with existing capture-count debounce and thresholds. Held provenance on joints required by a computed gesture SHALL prevent that gesture from starting or accumulating start debounce from held evidence alone. Existing native pinch/grab policy and flags SHALL keep their meaning. Sampling SHALL NOT synthesize gesture captures.

#### Scenario: Held fingertip near the thumb
- **WHEN** a held fingertip would satisfy computed pinch entry over repeated captures
- **THEN** it cannot initiate pinch, and fresh eligible captures must satisfy normal debounce before pinch can start

#### Scenario: Held finger closes the hand
- **WHEN** held joints required by curl classification would satisfy computed grab entry
- **THEN** they cannot initiate computed grab or accumulate its start count

#### Scenario: Native gesture signal
- **WHEN** provider native gestures are enabled by the existing SDK policy
- **THEN** their flags retain existing semantics independently of the computed-gesture held guard

### Requirement: Correction reset and safe mode boundaries

Correction and downstream temporal/gesture state SHALL retire on source, epoch, clock discontinuity, identity/handedness retirement, geometry, correction configuration, failure, Stop and disposal boundaries. Reused IDs SHALL NOT inherit prior support/anatomy. Mode transitions SHALL release held interactions without click and fence old mesh poses. Appearance-only edits SHALL NOT reset correction.

#### Scenario: Identity reused after retirement
- **WHEN** a new hand reuses a retired numeric ID or changes handedness
- **THEN** no previous correction anatomy, held reference or support history transfers into that hand

#### Scenario: Correction changes during a hold
- **WHEN** correction is enabled, disabled, replaced or bypassed during interaction
- **THEN** old holds release without click before the new mode admits input, and old samples/mesh cannot attach to it

#### Scenario: Appearance changes
- **WHEN** only skeleton appearance changes
- **THEN** correction state, filters and active holds continue unchanged

### Requirement: Distinct correction outcomes and latched bypass

Solver budget exhaustion SHALL use the best accepted valid result; insufficient measurements SHALL identify bounded held output or explicit unavailability. Throws, returned soft overruns, asynchronous or invalid results SHALL instead bypass the entire capture to current raw input. Three consecutive execution/validation failures SHALL latch correction off until explicit Retry, configuration change or a new run, with existing-style status.

#### Scenario: Solver work limit
- **WHEN** a solver returns a valid best accepted pose labelled budget-exhausted within the runtime allowance
- **THEN** that pose is used and is not counted as an execution failure

#### Scenario: Insufficient measurements
- **WHEN** a module returns an insufficient-measurement held result within grace
- **THEN** held provenance and original support age remain explicit without failure counting or confidence inflation

#### Scenario: Cold insufficient measurements
- **WHEN** insufficient measurements have no valid reusable history
- **THEN** unavailability is labelled separately from module failure and no synthetic supported result is invented

#### Scenario: Exception or invalid output
- **WHEN** a callback throws, returns late, returns a Promise or supplies invalid output
- **THEN** the complete frame uses current raw input, old correction state is retired and the execution-failure count advances

#### Scenario: Repeated callback failure
- **WHEN** three consecutive execution or validation failures occur
- **THEN** no more module callbacks run until an explicit recovery boundary, raw input continues and saved selection remains intact
