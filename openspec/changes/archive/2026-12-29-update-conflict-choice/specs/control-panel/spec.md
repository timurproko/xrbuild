## ADDED Requirements

### Requirement: Update offers a safe choice for held workspace files

When workspace files conflict with an update, the control panel SHALL show the affected files and full Update log in a dialog with Cancel and Update actions. Cancel SHALL leave local files and the workspace update unchanged. Update SHALL save the affected copies in a hidden Git backup before replacing them and continuing the update. A clean update SHALL require no conflict choice.

#### Scenario: Cancel a held update
- **WHEN** Update encounters conflicting workspace files and the person chooses Cancel
- **THEN** the local files remain unchanged and the workspace is not updated

#### Scenario: Update held files
- **WHEN** the person chooses Update for held files
- **THEN** their copies are saved in a hidden Git backup before the files change and the update continues

#### Scenario: Files change before confirmation
- **WHEN** a held file changes after the dialog is shown
- **THEN** Update replans the conflict and shows the revised choice rather than replacing that file

#### Scenario: Inspect a held result
- **WHEN** a person opens a held Update result
- **THEN** they can inspect each affected file's changes and the full log in separate fixed-height tabs

### Requirement: Update records held planning diagnostics

When fastForward returns a held result, the Update log SHALL identify the before commit, attempted landing, behind count and working-copy planner's edited-file set.

#### Scenario: Held result is logged
- **WHEN** a workspace Update returns held
- **THEN** one diagnostic log line contains those planning values
