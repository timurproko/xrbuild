# Spec Delta

## ADDED Requirements

### Requirement: Display card beside a tall side panel in fullscreen

In fullscreen, while the shown side panel reaches down to the Display card's bottom-right corner, the Display card SHALL sit to the left of the panel on the same bottom line, with the gap the panel keeps from the screen edge, so the panel never covers it. When the panel is shorter or hidden, or fullscreen ends, the card SHALL return to its corner.

#### Scenario: Full-height panel
- **WHEN** the side panel shown in fullscreen grows to the full height of the screen
- **THEN** the Display card sits to the left of the panel, level with its bottom, and nothing covers it

#### Scenario: Short panel
- **WHEN** the side panel shown in fullscreen ends above the Display card
- **THEN** the Display card stays in the view's bottom-right corner below the panel

#### Scenario: Hiding the panel or leaving fullscreen
- **WHEN** the person hides the full-height side panel or leaves fullscreen with it shown
- **THEN** the Display card returns to the view's bottom-right corner
