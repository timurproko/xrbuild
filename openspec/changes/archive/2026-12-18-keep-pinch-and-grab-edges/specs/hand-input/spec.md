# hand-input spec delta

## ADDED Requirements

### Requirement: Pinch and grab edges survive low render frame rates

Hand input SHALL count each hand's pinch and grab starts and ends as they are decided and expose the counts on every sampled hand. The Interactor and the pointer SHALL act on the starts and ends since their own previous frame, not on a comparison of the current flag with the previous frame's. The correction engine and its settings SHALL NOT change.

#### Scenario: Pinch shorter than the render interval
- **WHEN** a pinch starts and ends in 33 ms between two render frames 66 ms apart
- **THEN** the Interactor and the pointer each see exactly one start and one end

#### Scenario: Render frame rate at or above the hand rate
- **WHEN** each render frame sees at most one pinch or grab change
- **THEN** the Interactor and the pointer start and end exactly as they did before the counts existed

#### Scenario: Hand identity reused or counts absent
- **WHEN** a hand identity is reused after loss, or a hand carries no counts
- **THEN** counts keep increasing for the reused identity, and hands without counts fall back to comparing flags
