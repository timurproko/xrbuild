# Build pipeline spec delta

## ADDED Requirements

### Requirement: A package keeps its data in a shared folder

A package's frozen host configuration SHALL carry `dataFolder`, one plain folder name checked at Build, and the host SHALL read it before choosing its data directory so the app keeps its data in `%LOCALAPPDATA%\<dataFolder>\<package ID>`.

#### Scenario: Blank setting
- **WHEN** a package is built while the shared folder setting is blank
- **THEN** its configuration names the folder Apps

#### Scenario: Unsafe name
- **WHEN** a name could leave the local app data folder, name a Windows device or be the build tool's own folder
- **THEN** Build refuses it, and a host that reads such a name from `app.json` ignores it

### Requirement: Moving an app's earlier data never loses it

On start the host SHALL move the app's earlier `%LOCALAPPDATA%\<package ID>` folder into the shared folder as one rename, and SHALL leave it untouched when the target exists or the rename fails.

#### Scenario: Earlier folder
- **WHEN** a package with saved choices starts with a shared folder for the first time
- **THEN** the choices are in the shared folder and the earlier folder is gone

#### Scenario: Conflict or failed move
- **WHEN** the shared folder already holds the app, or the rename fails
- **THEN** both folders keep their files, and a failed move keeps the app on its earlier folder
