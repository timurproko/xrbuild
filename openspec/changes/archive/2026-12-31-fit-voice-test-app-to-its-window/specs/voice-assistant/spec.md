## ADDED Requirements

### Requirement: The test app fits its window

The test app SHALL lay out each state as an aligned grid of UI Kit controls that fits whole inside the part of the panel the window shows, at any window shape, with no two parts overlapping. Its controls SHALL show no status line, and each SHALL start at the value the summary states.

#### Scenario: A window of another shape than the display
- **WHEN** the test app runs in a window about 4:3, much wider or narrower than the display
- **THEN** its title, summary and every control of either state are drawn whole and apart

#### Scenario: Glow agrees with the summary
- **WHEN** the test app opens with glow at 50%
- **THEN** the Glow dial stands at 50%

### Requirement: Its settings tab reads Voice

Voice Assistant SHALL name its library settings Voice in a consuming app's App card, while the app keeps the name Voice Assistant.

#### Scenario: App card
- **WHEN** Voice Assistant is selected in the panel
- **THEN** its settings tab reads Voice
