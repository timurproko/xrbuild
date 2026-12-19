## MODIFIED Requirements

### Requirement: Consuming project settings show one conditional library tab

The separate Application card SHALL group parameters by each library that the current project consumes and that exposes parameters, including a library app consuming itself. Each library SHALL be one section of Application, which becomes one of its tabs when Application is collapsed; there SHALL NOT be a library or UI Kit tab in Runtime. Controls SHALL retain their existing conditions, values and edit restrictions.

#### Scenario: Launcher settings
- **WHEN** Launcher is selected and Runtime shows General
- **THEN** Application's UI Kit group shows the existing Theme control and its applicable companion controls

#### Scenario: Library app shows its own settings
- **WHEN** UI Kit is selected
- **THEN** Application exposes the project's declared Theme, including its existing supported live behavior

#### Scenario: App with no exposed library parameters
- **WHEN** the current app exposes no library parameters
- **THEN** Application is still present but no library groups or duplicate tabs are rendered

#### Scenario: Existing surfaces remain unchanged
- **WHEN** the user switches between Run, Publish and Build
- **THEN** the same consuming project's applicable library controls are available without changing the workflow action or adding controls to an app that does not expose them
