## ADDED Requirements

### Requirement: React status bar and console

The shared status bar, console drawer and rebuild dialog SHALL be drawn with React on every panel page while keeping their DOM ids, classes, data attributes and console API. Contributed console tabs SHALL keep their body, toolbar and strip slots.

#### Scenario: Status bar on any page
- **WHEN** an Apps, Plugins, Settings, Hands, Debug, Calibration or Design page loads
- **THEN** the status bar shows More, the needed maintenance action and the Jobs, Logs and Debug tabs

#### Scenario: Console opens on a tab
- **WHEN** a person selects the Jobs, Logs or Debug tab
- **THEN** the drawer opens on that tab with its filters and clear action, and selecting it again hides the drawer

#### Scenario: Contributed tab
- **WHEN** a panel extension registers a console tab
- **THEN** its tab, body, toolbar and strip slots exist and are removed when it disposes
