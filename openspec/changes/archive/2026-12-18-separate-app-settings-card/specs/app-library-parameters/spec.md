## MODIFIED Requirements

### Requirement: Consuming project settings show one conditional library tab

The separate App card SHALL group parameters by each library that the current project consumes and that exposes parameters, including a library app consuming itself. There SHALL NOT be a separate library or UI Kit tab. Controls SHALL retain their existing conditions, values and edit restrictions.

#### Scenario: Launcher settings
- **WHEN** Launcher is selected and Settings shows General
- **THEN** the App card's UI Kit group shows the existing Theme control and its applicable companion controls

#### Scenario: Library app shows its own settings
- **WHEN** UI Kit is selected
- **THEN** App exposes the project's declared Theme, including its existing supported live behavior

#### Scenario: App with no exposed library parameters
- **WHEN** the current app exposes no library parameters
- **THEN** App is still present but no library groups or duplicate tabs are rendered

#### Scenario: Existing surfaces remain unchanged
- **WHEN** the user switches between Run, Publish and Build
- **THEN** the same consuming project's applicable library controls are available without changing the workflow action or adding controls to an app that does not expose them

### Requirement: Settings changed during a run are temporary

While an app runs, a change to a live-capable setting (library parameters) SHALL apply to that run only: it SHALL reach the running app without restarting it and SHALL NOT be saved. Stopping the app, or starting another run, SHALL drop temporary values so the App card and the next run show the saved values. Next-start settings SHALL be locked while the app runs. One panel mechanism SHALL hold temporary values for every live-capable kind of setting.

#### Scenario: Trying a theme while the app runs
- **WHEN** the person changes the Theme in the App card while the app runs
- **THEN** the running app switches theme in place, nothing is written to the project, and after Stop the App card shows the saved theme again

#### Scenario: Setting that needs a restart
- **WHEN** the app runs
- **THEN** Platform, Display, Input and other next-start settings are locked with a note to stop the app first
