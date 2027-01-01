## MODIFIED Requirements

### Requirement: Open folder opens the Domain's data folder

The Domain input SHALL hold a folder button whenever its hint names a folder. With a Domain set it SHALL open the Domain's own folder, whether or not the app's folder inside it exists; without one it SHALL open the app's folder under Local AppData's Apps, resolving the known folders as the package's own launch does. It SHALL NOT create a folder, open a folder above it or show a notice, and SHALL be disabled while the folder is missing.

#### Scenario: The package has started before
- **WHEN** the person presses Open folder and its folder exists
- **THEN** Explorer shows that folder, with no notice

#### Scenario: Another app made the Domain folder
- **WHEN** a Domain is set and its folder exists without this app's folder inside it
- **THEN** the button is enabled and opens the Domain's folder

#### Scenario: The package has not started yet
- **WHEN** the button's folder does not exist yet
- **THEN** the button stays focusable but disabled, its tooltip and its description for screen readers read Folder not created yet, and a press opens nothing and shows no notice

#### Scenario: The folder appears while shown
- **WHEN** the built app's first start or another app makes the folder while the Other tab shows, or the Domain changes to one whose folder exists
- **THEN** the button enables within a few seconds, without a reload

#### Scenario: The folder goes before the press
- **WHEN** the folder disappears after the last check and the person presses the button
- **THEN** nothing opens, no notice shows and the button becomes disabled
