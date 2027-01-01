## MODIFIED Requirements

### Requirement: An Update's new page shows the last known apps

After an Update's restart reloads the Apps page, the new page SHALL show at once, drawn from the apps, run, selected app's settings, Debug settings, app icons and Output and Input lists the page before it knew, while the new panel's first reads run. Until those reads answer, Start, Build, Publish, Output and Input SHALL be disabled and say Refreshing. Until the restart, the page SHALL keep the apps and plugins it last read.

#### Scenario: The new panel is still reading
- **GIVEN** the Apps page shows an app and its settings, and an Update has restarted the panel with new page files
- **WHEN** the new panel has not yet answered the new page's read of the apps
- **THEN** the new page shows with the same app, settings, Debug settings and icon, Restarting stays, and Start is disabled and says Refreshing
- **AND** once the new panel has answered, Start is ready again and Restarting goes

#### Scenario: Output and Input on the new page
- **GIVEN** the Apps page shows an app's Output and Input, and an Update has restarted the panel with new page files
- **WHEN** the new panel has not yet answered the new page's read of the screens or the plugins
- **THEN** Output and Input show the values the page before knew, disabled, with Refreshing beside them
- **AND** once the new panel has answered both, they are ready again

#### Scenario: A change notice before the restart
- **GIVEN** an Update changed the files and the panel has not restarted yet
- **WHEN** a change notice arrives from the panel that still runs the code from before the Update
- **THEN** the page reads no apps or plugins from it and keeps showing them as it last read them

#### Scenario: A plugin change notice before the restart
- **GIVEN** an Update changed the files and the panel has not restarted yet
- **WHEN** a plugin change notice arrives from the panel that still runs the code from before the Update
- **THEN** the page reads no run settings, Debug presets or navigation from it until the restart

#### Scenario: An Update that ends without a restart
- **WHEN** an Update fails, is cancelled or needs no restart
- **THEN** the page reads the apps again for any change notice it held

#### Scenario: A restart that waits for an app or fails
- **GIVEN** an Update changed the files and its restart waits for a running app, or has failed
- **WHEN** a change notice arrives, or the page held one
- **THEN** the page reads the apps, the plugins and what the notice asks for from the panel that still answers
