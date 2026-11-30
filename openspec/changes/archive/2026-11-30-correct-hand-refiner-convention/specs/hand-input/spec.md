# Spec Delta

## MODIFIED Requirements

### Requirement: Fixed hand anatomy and opposition
Refined joints SHALL obey fixed bone lengths and joint-specific angular limits by construction. Early reliable observations SHALL seed per-hand size and proportions; supported dimensions SHALL calibrate independently through robust multi-frame windows without requiring all joints. Active lengths SHALL remain fixed between accepted updates. Switchable wide hard bounds SHALL permit open, fist, pointing, pinch and full thumb opposition, without a typical-pose penalty.

#### Scenario: Stable supported calibration
- **WHEN** a sufficient supported window has stable measured dimensions
- **THEN** its accepted per-hand dimensions become fixed and subsequent noisy or unsupported measurements cannot change them outside an explicitly accepted update

#### Scenario: Unstable startup
- **WHEN** observations contain missing joints, inconsistent dimensions or isolated jumps
- **THEN** missing or inconsistent dimensions retain their previous fixed values while independently reliable dimensions can seed or calibrate; no single noisy sample permanently fixes anatomy

#### Scenario: Opposed thumb
- **WHEN** a supported thumb opposes across the palm toward finger pads within the model limits
- **THEN** refinement preserves that range without clipping it to a generic finger swing limit

#### Scenario: Limits comparison
- **WHEN** the same generated motion and fault fixtures run with hard limits enabled and disabled
- **THEN** quality and lag results are reported separately, with exact bones in both modes and no typical-pose penalty in either

#### Scenario: Partial reliable hand
- **WHEN** a hand repeatedly supports its palm and several bones but never all 21 joints simultaneously
- **THEN** those observed dimensions can personalize independently, while unsupported dimensions cannot learn from imputed or zero-score coordinates

#### Scenario: Early size and proportions
- **WHEN** the first reliable frames describe a hand with a longer palm and different finger proportions from the fallback template
- **THEN** an early multi-frame seed reflects those measured dimensions rather than retaining a uniformly scaled small template until full-hand support arrives

## ADDED Requirements

### Requirement: Provider-convention palmward flexion
Positive finger flexion SHALL curl toward the palm on both labelled hands in panel coordinates, preserving provider labels and chirality. Bilateral convention evidence SHALL include provider-authored geometry and coordinate/adapter contracts, not only the refiner's own generated poses.

#### Scenario: Mirrored provider hands
- **WHEN** provider-convention left and right hands with independently authored palmward curls are refined with angular limits enabled
- **THEN** curled finger flexion is positive and inside its limits on both hands, and output bends toward the anatomically correct palm side without swapping labels

### Requirement: Visible anatomy acceptance
Every accepted anatomy seed or calibration update SHALL identify its capture time, revision, changed dimensions, old/new values and evidence count in diagnostics. A pose SHALL have exact lengths for its active anatomy; lack of an accepted update SHALL leave those lengths unchanged. Provider confidence and observation support SHALL remain separate from calibration status.

#### Scenario: Accepted partial update
- **WHEN** a subset of dimensions passes its multi-frame gate
- **THEN** diagnostics identify that subset and the accepted revision, unchanged dimensions retain their lengths, and the same frame's output uses the newly accepted anatomy

#### Scenario: Rejected frame and reset
- **WHEN** a noisy or unsupported sample fails the gate, or the source/identity context is replaced
- **THEN** rejection does not silently change active dimensions and replacement does not inherit the previous context's calibration history

### Requirement: Persistent anatomy recovery without foreshortening shrink
Previously calibrated dimensions SHALL be re-estimable only through sustained mutually consistent admitted observations, with per-dimension cooldown and bounded steps. Brief faults and unsupported or rejected calibration observations SHALL NOT contribute. Better-supported, less-foreshortened evidence SHALL be preferred without template proportions; shorter views SHALL NOT erase a longer good-support dimension. Updates SHALL reset affected priors and velocities.

#### Scenario: Stable startup mis-sizing
- **WHEN** a calibrated dimension persistently disagrees with supported coherent measurements
- **THEN** a sustained accepted window can produce a bounded diagnosed update after cooldown, with exact unchanged lengths before acceptance

#### Scenario: Shorter foreshortened view
- **WHEN** a bone already measured longer under robust good support appears shorter for a sustained view
- **THEN** the shorter observations cannot shrink the active length below that protected measurement

#### Scenario: Brief and rejected faults
- **WHEN** isolated jumps, translated digits, brief corruption or unsupported coordinates arrive
- **THEN** rejected observations do not enter calibration evidence and brief intervals cannot trigger a new anatomy acceptance

### Requirement: Provider-reference refinement evidence
Provider-derived regressions SHALL complement model-generated tests with both existing recordings and both synthetic-provider hands. They SHALL bound clean still-frame distance by joint group and assert positive feasible flexion on independently authored bilateral curls. Matched before/after benchmark columns SHALL retain current SDK defaults and report reference distances, jitter, bone variation, angle jumps, fault recovery, cost and coverage without claiming physical ground truth.

#### Scenario: Recorded clean still frames
- **WHEN** eligible clean still frames from each existing recording are replayed causally
- **THEN** wrist, finger bases, thumb, proximal joints, distal joints and fingertips each satisfy documented provider-distance bounds with explicit sample counts and startup/calibration treatment

#### Scenario: Matched comparative publication
- **WHEN** updated refiner results are published
- **THEN** all/still capture-reference distances and the existing stability, fault and cost metrics show exact before/after revisions against unchanged SDK settings, including missing outputs, calibration transitions and every remaining regression
