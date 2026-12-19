## MODIFIED Requirements

### Requirement: The frame-rate governor can be turned off

The host SHALL leave the page at its configured rate and SHALL NOT request timing for the governor when the governor is off. The command line (`--frame-governor`) wins over the saved setting, which is `"frameGovernor": false` in the config file or its `plugins.desktop` block, written by the desktop Run switch **Adaptive FPS** in Runtime's Render section.

#### Scenario: Governor off
- **WHEN** the host starts with `--frame-governor=off` and tracking is slow
- **THEN** the page stays at 60 fps and the Session card shows the governor as off

#### Scenario: Governor off beside the hand timeline
- **WHEN** the host starts with the governor off and the hand timeline opted in
- **THEN** the timeline still receives timing and the page rate is not changed

#### Scenario: Packaged app
- **WHEN** the saved setting is off and the app is built or exported with any display
- **THEN** the packaged host config keeps `frameGovernor: false`

#### Scenario: Turn Adaptive FPS off
- **WHEN** the person turns Adaptive FPS off in Render for a desktop app
- **THEN** the app's saved `general.frameGovernor` is false and its next run starts with the governor off
