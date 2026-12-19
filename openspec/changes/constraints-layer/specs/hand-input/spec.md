## ADDED Requirements

### Requirement: Post-filter correction runs on the final joints

A `post-filter` correction module SHALL run per hand at capture after the SDK filter, or after Smoothing when Smoothing owns smoothing, and again on the joints of every display sample. Computed gestures, the SDK's raw keypoints and meshes SHALL read the constrained joints. Prediction velocity SHALL use the previous unconstrained joints. Display samples SHALL not advance gesture debounce.

#### Scenario: Gestures read constrained joints
- **WHEN** Constraints is on and a hand is captured
- **THEN** the hand's raw keypoints equal the solver's output for the incoming raw keypoints

#### Scenario: Every shown frame
- **WHEN** a hand is sampled for display with a post-filter module on
- **THEN** the module's sample call receives the joints about to be shown and its output is what is shown
