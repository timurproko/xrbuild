## REMOVED Requirements

### Requirement: Skeleton layers share one allowance and a fixed order
**Reason**: The skeleton layers now run in the order the person sets by dragging their cards, so the order is no longer fixed.
**Migration**: A preset saved before this change lists Smoothing before Constraints and keeps that run order; the requirement below replaces this one.

## ADDED Requirements

### Requirement: Skeleton layers share one allowance and run in the listed order

Correction layers SHALL run in the order the stack lists them. With Constraints first, Constraints SHALL solve each capture and Smoothing SHALL work on the solved joints and give the final ones. Each frame's capture and each display sample SHALL give all layers together one 2 ms allowance, spent in run order; a layer that would exceed what remains SHALL fall back to its existing failure behaviour for that frame instead of delaying the frame.

#### Scenario: Smoothing listed first
- **WHEN** a stack lists Smoothing before Constraints
- **THEN** the corrected joints equal Smoothing's output passed through Constraints

#### Scenario: Constraints listed first
- **WHEN** a stack lists Constraints before Smoothing
- **THEN** Smoothing works on each capture as Constraints solved it, and the corrected joints are Smoothing's output

#### Scenario: Shared allowance
- **WHEN** each of two layers alone fits within 2 ms but together they do not
- **THEN** the later layer in the order is bypassed for that frame and the frame is delivered on time

#### Scenario: Order changed while running
- **WHEN** the order of two running layers changes
- **THEN** both layers keep running, tracked hands restart once, and the following frames run in the new order

#### Scenario: Joint rotations for the viewer
- **WHEN** both layers run with Constraints last and the viewer asks for a comparison
- **THEN** the comparison carries each joint's rotation from Constraints and the joints Smoothing produced, while the hand an app receives carries neither

#### Scenario: No joint rotations with Smoothing last
- **WHEN** both layers run with Constraints first
- **THEN** neither the viewer comparison nor hand mesh plugins receive joint rotations, because Smoothing gives the final joints
