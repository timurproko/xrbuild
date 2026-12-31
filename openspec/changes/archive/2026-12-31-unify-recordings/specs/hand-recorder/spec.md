## MODIFIED Requirements

### Requirement: Saved selection and stable Input recorder identity

Successful finalization SHALL select the newly committed clip once and restore ordinary range controls without auto-Play. User-facing title/notifications SHALL say Recorder; technical hand-recorder folder/id/config and existing settings/library SHALL remain unchanged.

#### Scenario: Save succeeds
- **WHEN** the take's raw file and sidecar are committed
- **THEN** its row appears selected, with full initial range and no new row details or controls

#### Scenario: Existing duration setting
- **WHEN** this delivery is installed over an existing enabled recorder
- **THEN** its enablement, configured duration and recorded files retain their identity without migration

## ADDED Requirements

### Requirement: New recordings live in the user profile folder

New photos and Hands takes SHALL be written under the user profile's `.xrbuild/recordings/photo` and `.xrbuild/recordings/hands`, whether or not the workspace has its own `.xrbuild`. Existing workspace `screenshots` and `recordings` content SHALL stay where it is and still be listed.

#### Scenario: Workspace with its own data folder
- **WHEN** a photo is taken in a workspace that holds a `screenshots` folder
- **THEN** the new photo is written to the user folder and the older photos are still listed, unmoved

### Requirement: One Recordings drawer

The Recordings drawer SHALL list photos and Hands takes newest first with platform and format filters, show each take's recording platform, and open a take without sending it to a running app. Replay SHALL happen only through "Replay in running app".

#### Scenario: Open a take
- **WHEN** a person opens a Hands tile
- **THEN** its skeleton plays locally and no running app receives input
