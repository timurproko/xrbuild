## ADDED Requirements

### Requirement: Review what Update brings

Choosing Update SHALL open its dialog on a plain list of what Update would apply, read with Git alone, grouped Core then Workspace, each change with its pull request number, name and folded details. A primary Update SHALL start the update, and Cancel SHALL appear only while it runs.

#### Scenario: Changes are coming

- **WHEN** the person chooses Update and either checkout is behind origin's default branch
- **THEN** the dialog shows the last list with Update disabled while it refreshes, then the new list with a count, and its only button is the primary Update

#### Scenario: Closing the review

- **WHEN** the person uses the corner close or Escape before pressing Update
- **THEN** the read stops, no update job starts and no checkout, index or file changes

#### Scenario: Nothing new

- **WHEN** both checkouts match origin's default branch and no earlier update is unfinished
- **THEN** the dialog says it is already up to date, lists "No new changes." per checkout and offers only Close

#### Scenario: Origin cannot be read

- **WHEN** neither checkout can be read
- **THEN** the dialog says it could not check, keeps the last list under a warning and offers only a primary Retry
- **AND** when only one checkout cannot be read, it keeps Update, adds Retry and does not pin the unread checkout

### Requirement: Update applies the reviewed commits

Update SHALL land exactly the commit each checkout's review listed. A change merged to origin after the review SHALL wait for the next Update, and the job log SHALL name it. A reviewed commit that origin's fetched history no longer holds SHALL fail the update with the message for a rewritten remote branch.

#### Scenario: A change merges after the review

- **WHEN** origin gains a commit between the review and the press of Update
- **THEN** the checkout ends at the reviewed commit, the log says origin is past the list that was reviewed, and the next review lists the later commit

#### Scenario: Reading changes nothing

- **WHEN** the list is read
- **THEN** no branch, index, working file or update marker changes in either checkout
