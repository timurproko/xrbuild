## MODIFIED Requirements

### Requirement: Screenshots panel

The console SHALL offer a Screenshots panel in the Panels list of More. While the panel is hidden, the camera button in the run bar SHALL be hidden too, and it SHALL return with the panel. The camera SHALL be enabled only while an app runs on Browser, Desktop, Station or Headset and no capture is under way. Captures SHALL be kept in the workspace `screenshots` folder, which ignores itself in Git, and SHALL be listed newest first with a platform filter that defaults to All platforms.

#### Scenario: Panel hidden
- **WHEN** the person unchecks Screenshots in Panels
- **THEN** the tab leaves the status bar and the camera leaves the run bar

#### Scenario: Capture while an app runs
- **WHEN** the person presses the camera while an app runs on Station
- **THEN** a card appears in the panel with the left eye as its picture and the app's name and Station under it
