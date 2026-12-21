## ADDED Requirements

### Requirement: Hands dialog waits for presets

The Presets icon in an app's Hands dialog SHALL be disabled during the first preset list request. Once the list loads, the icon SHALL open the preset menu when the app is idle. Preset management SHALL remain locked while the app runs.

#### Scenario: Open presets after a slow load
- **WHEN** a person presses Presets while the Hands dialog waits for the first list
- **THEN** the disabled icon does not open a loading menu
- **AND** after the list arrives, the next press opens the loaded menu if the app is idle

#### Scenario: Initial request fails
- **WHEN** the first list request fails while the app is idle
- **THEN** the Presets icon permits access to Retry rather than leaving the menu inaccessible
