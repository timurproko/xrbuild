## ADDED Requirements

### Requirement: Live Adaptive FPS for a desktop run

The panel SHALL let a person switch Adaptive FPS in a matching running desktop app using the existing Runtime switch. The panel SHALL reflect host confirmation, leave saved values and presets unchanged and discard live state at Stop. This SHALL NOT change the performance badge thresholds.

#### Scenario: Compare in the same scene
- **WHEN** a person turns Adaptive FPS off and back on during a desktop run
- **THEN** the same running host confirms the applied state and page limit without a relaunch or settings save

#### Scenario: A run cannot accept a change
- **WHEN** the host is incompatible, the selected run has ended or the command fails
- **THEN** the panel does not claim a successful change or transfer the request to a different run or saved settings

#### Scenario: Stop after an override
- **WHEN** the app stops with a live override different from its launch setting
- **THEN** the switch shows the saved value again and a new run uses that value
