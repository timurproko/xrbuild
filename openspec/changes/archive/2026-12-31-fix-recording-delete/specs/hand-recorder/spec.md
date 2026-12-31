## ADDED Requirements

### Requirement: A confirmed Delete takes the recording away at once

When a person confirms Delete for a photo or a Hands take in the Recordings drawer, its tile SHALL leave at once while
its files are removed behind it. A list refresh that still names it SHALL NOT draw it again. When the removal fails, the
tile SHALL come back in its place with a notice that names the recording and the reason. When its file is already gone,
the tile SHALL stay away with no notice. Quick deletions in a row SHALL each remove only their own recording.

#### Scenario: Slow removal
- **WHEN** a person confirms Delete for a photo and its files take longer to remove than a list refresh
- **THEN** its tile leaves at once and does not come back, and its files are then removed

#### Scenario: Removal refused
- **WHEN** the Recorder's library is held by another change and refuses a confirmed Delete of the take Wave
- **THEN** Wave's tile comes back between its neighbours with the notice Could not delete Wave: Recording library is busy; retry

#### Scenario: Folder removed while the panel runs
- **WHEN** the older workspace `recordings` folder is removed and a person deletes a tile still drawn from it
- **THEN** that tile and the folder's other tiles leave by the next refresh with no notice

### Requirement: Hands takes delete with their listed revision

Delete for a Hands take SHALL name the revision the drawer last listed for it, including one a range save in the viewer
just returned, so a take in the user folder or in the older workspace `recordings` folder is removed on the first
confirmation without a reload. The Recorder SHALL still refuse a change that names an older revision.

#### Scenario: Older take without a platform
- **WHEN** a person deletes an Untitled take kept in the workspace `recordings` folder from before platforms were recorded
- **THEN** it is removed on the first confirmation and no notice shows

### Requirement: Show in folder for every recording

Each tile's right-click menu SHALL offer Show in folder above Delete for photos and Hands takes. For a take it SHALL open
the folder that holds the take's file, with the file selected, through the panel's one open-folder route; only a take
the Recorder lists SHALL be opened.

#### Scenario: Older take
- **WHEN** a person chooses Show in folder on an older take kept in the workspace `recordings` folder
- **THEN** that folder opens with the take's file selected

### Requirement: Delete in the viewer

The viewer's More actions menu SHALL end with Delete in the danger tone, which opens the same confirmation above the
viewer; Cancel SHALL leave the viewer as it was. After Delete the viewer SHALL show the next recording, or the previous
one when it was the last, and close when none is left. The Hands viewer SHALL have the menu with Show in folder and
Delete. While the menu is open, no tooltip of the header's other buttons SHALL show over it.

#### Scenario: Delete the last of two
- **WHEN** a person deletes the second of two photos from its viewer
- **THEN** the viewer shows the first photo with 1 of 1

#### Scenario: Cancel
- **WHEN** a person chooses Delete in the viewer and then Cancel
- **THEN** the viewer still shows the same recording with focus, and nothing is removed
