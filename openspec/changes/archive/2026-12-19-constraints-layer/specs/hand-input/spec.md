## ADDED Requirements

### Requirement: Post-filter correction runs on the final joints

A `post-filter` correction module SHALL run per hand at capture after the SDK filter, or after Smoothing when Smoothing owns smoothing, and again on the joints of every display sample. Computed gestures, the SDK's raw keypoints and meshes SHALL read the constrained joints. Prediction velocity SHALL use the previous unconstrained joints. Display samples SHALL not advance gesture debounce.

#### Scenario: Gestures read constrained joints
- **WHEN** Constraints is on and a hand is captured
- **THEN** the hand's raw keypoints equal the solver's output for the incoming raw keypoints

#### Scenario: Every shown frame
- **WHEN** a hand is sampled for display with a post-filter module on
- **THEN** the module's sample call receives the joints about to be shown and its output is what is shown

## MODIFIED Requirements

### Requirement: Correction temporal ownership interface

Correction modules SHALL declare `owns-smoothing`, `pre-filter` or, for core modules only, `post-filter`. The first SHALL supply constrained capture smoothing and display prediction, with SDK axis smoothing/prediction skipped. The second SHALL clean capture joints before SDK filtering/prediction, followed by fixed-length restoration. The third runs on the final joints. The soft callback-plus-validation allowance SHALL remain 2 ms and SHALL NOT be described as preemptive.

#### Scenario: Plugin owns temporal behavior
- **WHEN** an explicitly selected owns-smoothing module processes a capture and is sampled for display
- **THEN** its validated temporal pose is used without SDK axis filtering or prediction and without advancing capture gesture debounce on sampling

#### Scenario: Capture-only refiner
- **WHEN** the built-in Smoothing, which replaced the capture-only refiner, is registered for live use
- **THEN** it is clearly experimental and declares owns-smoothing, supplying its own smoothing and display prediction

#### Scenario: Existing runtime use
- **WHEN** correction is Off or no correction has been selected
- **THEN** no correction callback or capture copy runs and existing filtering, prediction, gestures and native signals remain exactly unchanged
