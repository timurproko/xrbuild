# Control panel spec delta

## ADDED Requirements

### Requirement: The shared data folder is a workspace setting

Settings SHALL offer one workspace-wide name for the shared packaged-app data folder, blank meaning Apps, and SHALL refuse a name that is not one plain folder name.

#### Scenario: Name saved
- **WHEN** the person sets a valid name
- **THEN** the next package build carries it

### Requirement: Logs are kept in the workspace

The panel SHALL write each app's host log to `<workspace>\logs\apps\<app id>\` and its own log to `<workspace>\logs\panel\`, keeping browser caches in its local data folder.

#### Scenario: Two apps run in turn
- **WHEN** a second app runs after the first
- **THEN** the first app's host log is still in its own folder
