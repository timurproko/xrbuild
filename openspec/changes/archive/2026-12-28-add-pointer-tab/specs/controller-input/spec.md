## ADDED Requirements

### Requirement: Rays and hit dots follow the pointer look

The runtime SHALL draw each beam in the look's ray colour and each hit dot in its style, scale and colour. A beam SHALL brighten over a control, a hit dot SHALL tighten over a target and dip while the control is pressed, and the hit dot SHALL show with a beam only while the look's ray Dot is on.

#### Scenario: Ray Dot off
- **WHEN** the ray Dot is off and a beam meets a control
- **THEN** the beam ends there and no dot is drawn

#### Scenario: No beam draws the dot
- **WHEN** Controller models is Off and a ray meets a control
- **THEN** the dot shows whatever the ray Dot setting is
