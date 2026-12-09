## MODIFIED Requirements

### Requirement: Controllers show a ray and a hit cursor

While a controller is tracked in a headset session the runtime SHALL draw a simple line along its target ray and a
small cursor where the ray meets a target or control surface. It SHALL draw controller models and load their files
only as the `controller-models` setting asks, from the app's own files; with `off` it SHALL draw no line.

#### Scenario: Ray ends on the hit
- **WHEN** a controller's ray meets a Button
- **THEN** its drawn line ends at the hit point and its cursor shows there

#### Scenario: Untracked controller is hidden
- **WHEN** a controller has no pose in a frame or leaves the session
- **THEN** its line and cursor are hidden

#### Scenario: Simple setting draws no model
- **WHEN** a headset app with controller models set to `simple` runs and a controller is tracked
- **THEN** only its line and cursor are drawn and no model file is requested
