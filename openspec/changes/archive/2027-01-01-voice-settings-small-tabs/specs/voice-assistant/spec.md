## MODIFIED Requirements

### Requirement: Its settings tab reads Voice

Voice Assistant SHALL name its library settings Voice Assistant in a consuming app's App card, while the app's own card titles them App. It SHALL group its settings into the small tabs General, Audio, Performance and Debug, end Performance with the Models row, and have no Voice switch: voice is always on. A saved Voice value SHALL be ignored, not refused.

#### Scenario: App card
- **WHEN** Voice Assistant is selected in the panel
- **THEN** its settings tab reads App and shows the small tabs General, Audio, Performance and Debug

#### Scenario: Another app uses it
- **WHEN** an app that uses Voice Assistant is selected
- **THEN** its library tab reads Voice Assistant with the same four small tabs

#### Scenario: Models need attention
- **WHEN** voice models are missing or downloading
- **THEN** the Performance small tab and the tab holding it show a warning dot

#### Scenario: An older app.json
- **WHEN** an app.json saves a Voice value for the library
- **THEN** it opens without an error and the value has no effect
