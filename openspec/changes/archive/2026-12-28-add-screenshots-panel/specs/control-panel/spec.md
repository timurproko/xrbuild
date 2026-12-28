# Spec Delta

## ADDED Requirements

### Requirement: Screenshots panel

The console SHALL offer a Screenshots panel in the Panels list of More. While the panel is hidden, the camera button in the run bar SHALL be hidden too, and it SHALL return with the panel. The camera SHALL be enabled only while an app runs on Browser, Desktop, Station or Headset and no capture is under way. Captures SHALL be kept in the workspace `screenshots` folder, which ignores itself in Git, and SHALL be listed newest first with a platform filter that defaults to All platforms.

#### Scenario: Panel hidden
- **WHEN** the person unchecks Screenshots in Panels
- **THEN** the tab leaves the status bar and the camera leaves the run bar

#### Scenario: Capture while an app runs
- **WHEN** the person presses the camera while an app runs on Station
- **THEN** a tile appears in the panel with the Station badge and the left eye as its picture

### Requirement: Screenshot preview

A tile SHALL open a full-window preview with the title at the left, previous and next arrows, and an n of m count. A stereo capture SHALL offer a Left eye and Right eye switch whose choice is remembered between previews. Copy image SHALL copy the chosen eye. Show in folder and Delete SHALL be in a right-click menu on each tile.

#### Scenario: Stereo capture
- **WHEN** the person opens a Station capture and picks Right eye
- **THEN** the right half of the image shows, and the next preview opens on the right eye
