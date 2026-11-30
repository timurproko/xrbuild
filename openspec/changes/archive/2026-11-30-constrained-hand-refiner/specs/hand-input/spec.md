# Spec Delta

## ADDED Requirements

### Requirement: Explicit standalone constrained refinement
An explicitly invoked refinement library SHALL accept one raw 21-joint hand with provider scores, mapped capture time, identity and reset context plus previous state. It SHALL return a corrected 21-joint pose with aligned provenance, residuals and new state when available. It SHALL NOT mutate raw input, scores or previous state, enable itself in live input, or depend on devices, renderers or model assets.

#### Scenario: Repeatable isolated invocation
- **WHEN** identical frozen input and previous state are passed twice to the standalone library
- **THEN** both calls yield identical results without mutation, external state or future-frame access

#### Scenario: Existing live hand processing
- **WHEN** an application does not explicitly invoke the library
- **THEN** its existing input, filtering, native fields, gestures, recording and mesh behavior remain unchanged

### Requirement: Fixed hand anatomy and opposition
Refined joints SHALL obey fixed bone lengths and joint-specific angular limits by construction. Per-hand lengths SHALL use bounded scaled defaults until a fully supported stable window calibrates them, then remain held until a reset. Switchable wide hard bounds SHALL permit open, fist, pointing, pinch and full thumb opposition, without a typical-pose penalty.

#### Scenario: Stable supported calibration
- **WHEN** a sufficient fully supported window has stable measured dimensions
- **THEN** its accepted per-hand lengths become fixed and subsequent noisy or unsupported measurements cannot change them

#### Scenario: Unstable startup
- **WHEN** observations contain missing joints, inconsistent dimensions or isolated jumps
- **THEN** calibration does not accept those samples as stable anatomy and output uses fixed scaled defaults

#### Scenario: Opposed thumb
- **WHEN** a supported thumb opposes across the palm toward finger pads within the model limits
- **THEN** refinement preserves that range without clipping it to a generic finger swing limit

#### Scenario: Limits comparison
- **WHEN** the same generated motion and fault fixtures run with hard limits enabled and disabled
- **THEN** quality and lag results are reported separately, with exact bones in both modes and no typical-pose penalty in either

### Requirement: Causal robust skeleton fitting
Refinement SHALL fit current measurements robustly under anatomical constraints using only provider scores, adjacent length consistency, isolated-jump consistency, predicted-pose distance and support age as trust evidence. It SHALL use previous refined motion as a bounded causal prediction, weakening the prior as support ages, without future frames or a delay buffer. Unsupported coordinates SHALL NOT become trusted measurements.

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
Refinement SHALL offer a switchable penalty that keeps current shape close to the previous refined hand after rigid palm alignment. This penalty SHALL be distinct from the independently switchable motion-predicted pose prior, weaken as support ages and never penalize coherent whole-hand rigid motion or pull toward typical articulation. Quality and lag comparisons SHALL report shape consistency on and off.

#### Scenario: Rigid motion preserves shape
- **WHEN** an unchanged articulation undergoes a supported rigid turn and translation
- **THEN** the aligned-shape term does not resist that motion

#### Scenario: Independent prior ablation
- **WHEN** shape consistency or the predicted-pose prior is disabled independently
- **THEN** the disabled term has no fitting influence while exact bone lengths and provider evidence remain unchanged

### Requirement: Refinement provenance and bounded lifetime
Each available joint SHALL carry observed, corrected or held provenance, separate from provider score, and a residual in metres against a finite raw position or explicit unknown otherwise. Held or rejected evidence SHALL NOT refresh support age. State SHALL reset on identity, handedness, source, epoch or geometry changes and bounded loss of support. No pose SHALL be held beyond the caller's grace deadline or the library's 400-ms ceiling.

#### Scenario: Corrected and held joints
- **WHEN** valid measured points are substantially moved by the fit and another joint lacks usable evidence
- **THEN** moved supported joints are marked corrected, unsupported imputed joints are marked held, and provider scores are unchanged

#### Scenario: Grace expiry
- **WHEN** the hand lacks sufficient support through the caller's configured grace deadline
- **THEN** the library returns explicit unavailability with no reusable held pose or old calibration state

#### Scenario: Context retirement
- **WHEN** the same numeric hand id arrives with a different side, source, epoch or geometry revision
- **THEN** previous pose, velocities, support history and calibrated anatomy are not transferred into the replacement context

#### Scenario: Repeated or backwards capture
- **WHEN** a frame repeats or predates the last accepted capture time within one context
- **THEN** it cannot advance prediction, support history, calibration or the grace deadline

### Requirement: Synthetic refinement quality and cost evidence
Deterministic tests SHALL cover model-generated open, fist, pinch, pointing and fast-turn motion, noise, fingertip teleport, dropped joints, zero-score garbage and one-frame jumps. They SHALL assert exact bone lengths, improved truth error on corrupted sequences, bounded clean-motion lag and correct provenance. An isolated runner SHALL report per-hand per-frame CPU timing separately from correctness assertions.

#### Scenario: Reproducible fault regression
- **WHEN** seeded faults are applied to known forward-kinematic motion
- **THEN** every corrected bone matches the active length within floating-point tolerance and corrupted-sequence truth error is lower than raw error

#### Scenario: Clean fast motion acceptance
- **WHEN** clean generated motion at 30 and 60 Hz turns rapidly and articulates
- **THEN** output truth error is bounded and measured lag remains below one capture interval

#### Scenario: CPU runner
- **WHEN** the isolated runner processes warmed single-hand motion
- **THEN** it reports sample count, environment, mean and percentile milliseconds per hand per frame, distinguishing startup/calibration from steady state
