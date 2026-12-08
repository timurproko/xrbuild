## ADDED Requirements

### Requirement: Exports carry the app's name and the Run settings

A source export SHALL be named `<App name>-<generation>.zip` with launchers `<App name>.cmd` and `<App name>.sh`, and SHALL package what RUN shows through the same run inputs as Build: display, monitor, inputs, fullscreen, 2D, display fallback, plugins and the app's cursor.

#### Scenario: Export an app
- **WHEN** the person exports an app named Demo
- **THEN** the export is `Demo-<generation>.zip` with `Demo.cmd` and `Demo.sh`, and starts with the settings RUN shows
