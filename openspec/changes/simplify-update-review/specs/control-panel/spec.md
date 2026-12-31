## MODIFIED Requirements

### Requirement: Review what Update brings

Choosing Update SHALL open its dialog on a plain list of what Update would apply, read with Git alone, grouped Core then Workspace, each change with its pull request number, name and folded details. Only a checkout with changes, or one that could not be read, SHALL be listed. A primary Update SHALL start the update, and Cancel SHALL appear only while it runs.

#### Scenario: Changes are coming

- **WHEN** the person chooses Update and either checkout is behind origin's default branch
- **THEN** while it checks the dialog is the small progress dialog with a spinner, "Checking for updates", one line and the corner close, and no list or button
- **AND** it then grows into the new list without a jump, titled with the count over "Checked origin just now.", and its only button is the primary Update

#### Scenario: One checkout has nothing new

- **WHEN** only one checkout is behind origin's default branch
- **THEN** the other checkout is not listed, heading included

#### Scenario: Reading a change's details

- **WHEN** the person opens a change's details
- **THEN** its description shows in the inset block a job's output uses in Jobs, with its copy button, and a long description scrolls inside that block

#### Scenario: Closing the review

- **WHEN** the person uses the corner close or Escape before pressing Update, while it checks or on the list
- **THEN** the read stops, no update job starts and no checkout, index or file changes

#### Scenario: Nothing new

- **WHEN** both checkouts match origin's default branch and no earlier update is unfinished
- **THEN** the dialog says it is already up to date, lists no checkout and offers only Close

#### Scenario: Origin cannot be read

- **WHEN** neither checkout can be read
- **THEN** the dialog says it could not check, keeps the last list's changes under a warning and offers only a primary Retry
- **AND** when only one checkout cannot be read, it keeps Update, adds Retry, lists that checkout with its warning and does not pin it
