# hand-input spec delta

## ADDED Requirements

### Requirement: Readers count each pinch once

A reader of a hand's edge counts SHALL start from the counts the hand has when the reader first sees it, so only a pinch or grab still held counts as a start. It SHALL press once for each pinch that opened and closed since its previous frame, and drop a pinch it could not press for.

#### Scenario: Hand lost and found again
- **WHEN** a hand that pinched earlier is lost for longer than the tracking grace period and returns with the same identity, open
- **THEN** the Interactor and the pointer press nothing

#### Scenario: Pinch during a seek's warm-up
- **WHEN** a seek reconstructs a pinch in its warm-up window and the first reader frame after the seek is the first visible frame, with the hand open
- **THEN** the Interactor and the pointer press nothing

#### Scenario: Two quick pinches between two render frames
- **WHEN** a hand pinches and releases twice between two render frames over a target and a panel
- **THEN** the Interactor ends and engages the target twice, and the pointer sends two press and release pairs with two clicks

#### Scenario: Pinch made away from every control
- **WHEN** a hand pinches away from every target and the panel, then moves over one with the hand open
- **THEN** nothing is pressed
