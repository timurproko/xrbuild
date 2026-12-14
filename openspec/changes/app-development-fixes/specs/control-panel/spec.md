## ADDED Requirements

### Requirement: Duplicate a project from its row menu

The project row menu SHALL offer Duplicate for a live project with a valid manifest. It SHALL ask for the new name
like New project, copy the app into a new folder in the source's section of the project workspace, give the copy its
own name, package name and package identity, leave out build output, caches and signing identities, and refuse while
the source runs or has an active job.

#### Scenario: A workspace app is duplicated into its section

- **WHEN** the user chooses Duplicate on an idle workspace app in a section and enters a free name
- **THEN** a new project with that name appears in the same section and is selected
- **AND** its manifest name, `package.json` name and platform package title are the new name

#### Scenario: An embedded app is duplicated into the workspace

- **WHEN** the user duplicates an embedded app from the core section
- **THEN** an editable copy is created in the project workspace's section of the same name

#### Scenario: Per-app identities are regenerated

- **GIVEN** the source has a packaged platform identity and a publication route
- **WHEN** it is duplicated
- **THEN** the copy's package ID is derived from the new name, or empty when the packager declares no rule
- **AND** the copy has no packaging history and no publication route

#### Scenario: Build output and secrets are not copied

- **GIVEN** the source holds `node_modules`, build output, logs and a signing identity
- **WHEN** it is duplicated
- **THEN** none of them exist in the copy

#### Scenario: A taken name is refused

- **WHEN** the entered name maps to a folder that another project already uses
- **THEN** the dialog stays open with "A project with this name already exists." and nothing is written

#### Scenario: A busy source is refused

- **WHEN** the source app is running or has an active job
- **THEN** the panel refuses the duplicate with a conflict and writes nothing

#### Scenario: Archived and broken projects offer no Duplicate

- **WHEN** the row menu opens for an archived project or one with a broken manifest
- **THEN** Duplicate is hidden

### Requirement: A created project shows at once

After New project or Duplicate succeeds, the panel SHALL list, select and draw the new project's detail pane and run
header from the server's create answer without waiting for the full project reload. While the server creates it, the
dialog's confirm button SHALL show progress.

#### Scenario: The detail pane is drawn from the create answer

- **WHEN** the server answers a New project or Duplicate request
- **THEN** the new project appears selected in its section with its detail pane and run header drawn at once
- **AND** the full project list reloads in the background

#### Scenario: The dialog shows progress

- **WHEN** the user confirms New project or Duplicate
- **THEN** the confirm button shows a spinner and "Creating…" or "Duplicating…" until the server answers
