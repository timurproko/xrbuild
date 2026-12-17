# App library parameters delta

## MODIFIED Requirements

### Requirement: Consuming project settings show one conditional library tab

The pinned App section SHALL group parameters by each library that the current project consumes and that exposes parameters, including a library app consuming itself. There SHALL NOT be a separate library or UI Kit tab. Controls SHALL retain their existing conditions, values and edit restrictions.

#### Scenario: Launcher settings
- **WHEN** Launcher is selected and App is opened
- **THEN** its UI Kit group shows the existing Theme control and its applicable companion controls

#### Scenario: Library app shows its own settings
- **WHEN** UI Kit is selected
- **THEN** App exposes the project's declared Theme, including its existing supported live behavior

#### Scenario: App with no exposed library parameters
- **WHEN** the current app exposes no library parameters
- **THEN** App is still present but no library groups or duplicate tabs are rendered

#### Scenario: Existing surfaces remain unchanged
- **WHEN** the user opens App on Run, Publish or Build
- **THEN** the same consuming project's applicable library controls are available without changing the workflow action or adding controls to an app that does not expose them
