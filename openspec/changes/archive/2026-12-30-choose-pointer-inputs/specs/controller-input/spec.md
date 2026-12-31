## MODIFIED Requirements

### Requirement: Rays and hit dots follow the pointer look

The runtime SHALL draw each beam in the look's ray colour and each hit dot in its style, scale and colour. A beam SHALL brighten over a control, a hit dot SHALL tighten over a target and dip while the control is pressed. A hit dot SHALL show only for an input whose dot is on: a hand's with or without its beam, a controller's with or without its beam. A hand whose dot is on SHALL point and press like one with its beam.

#### Scenario: Ray Dot off
- **WHEN** the ray Dot is off and a beam meets a control
- **THEN** the beam ends there and no dot is drawn

#### Scenario: No beam and no dot
- **WHEN** a controller draws no beam, its dot is off and its ray meets a control
- **THEN** no dot is drawn

#### Scenario: No beam draws the dot
- **WHEN** a controller draws no beam, its dot is on and its ray meets a control
- **THEN** the dot shows where the ray meets the control

#### Scenario: Hand dot without its beam
- **WHEN** the hand ray is off, the hand's dot is on and the hand's target ray meets a control
- **THEN** the dot shows there without a beam, and a pinch presses that control
