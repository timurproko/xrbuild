## ADDED Requirements

### Requirement: Skeleton layers share one allowance and a fixed order

Correction layers SHALL run in a fixed order, Smoothing then Constraints, whatever order they are listed in. Each frame's capture and each display sample SHALL give all layers together one 2 ms allowance; a layer that would exceed what remains SHALL fall back to its existing failure behaviour for that frame instead of delaying the frame.

#### Scenario: Fixed order
- **WHEN** a stack lists Constraints before Smoothing
- **THEN** the corrected joints equal Smoothing's output passed through Constraints

#### Scenario: Shared allowance
- **WHEN** each of two layers alone fits within 2 ms but together they do not
- **THEN** the layer that overruns the remaining allowance is bypassed for that frame and the frame is delivered on time

#### Scenario: Joint rotations for the viewer
- **WHEN** both layers run and the viewer asks for a comparison
- **THEN** the comparison carries each joint's rotation from Constraints and the joints Smoothing produced, while the hand an app receives carries neither
