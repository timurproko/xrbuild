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

#### Scenario: Display lead for an owns-smoothing sample
- **WHEN** the page samples an owns-smoothing module for a frame that lights the panel 69 ms after its draw
- **THEN** the module's sample request carries a 69 ms display lead beside the sample time, which already includes it
