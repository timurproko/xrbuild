## ADDED Requirements

### Requirement: An Update's new page shows the last known apps

After an Update's restart reloads the Apps page, the new page SHALL show at once, drawn from the apps, run and selected app's settings the page before it knew, while the new panel's first reads run. Until those reads have answered, Start, Build and Publish SHALL be disabled and say Refreshing. From the start of an Update until the restart, the page SHALL keep the apps it last read.

#### Scenario: The new panel is still reading
- **GIVEN** the Apps page shows an app and its settings, and an Update has restarted the panel with new page files
- **WHEN** the new panel has not yet answered the new page's read of the apps
- **THEN** the new page shows with the same app and settings, Restarting stays, and Start is disabled and says Refreshing
- **AND** once the new panel has answered, Start is ready again and Restarting goes

#### Scenario: A change notice before the restart
- **GIVEN** an Update changed the files and the panel has not restarted yet
- **WHEN** a change notice arrives from the panel that still runs the code from before the Update
- **THEN** the page reads no apps from it and keeps showing the apps as it last read them

#### Scenario: An Update that ends without a restart
- **WHEN** an Update fails, is cancelled or needs no restart
- **THEN** the page reads the apps again for any change notice it held
