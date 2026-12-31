## MODIFIED Requirements

### Requirement: Passive remote updates share maintenance indicators

The panel SHALL check the core and selected workspace origin default branches at startup and every five minutes while idle with a lightweight query that neither fetches, pulls nor changes repository files. When it finds new commits, the panel SHALL read the list Update opens, fetching only origin's default branch into its remote-tracking ref, and SHALL make Update eligible under the maintenance priority, with its own colour and reason on hover, only once that list is read.

#### Scenario: Either repository has a new remote tip
- **WHEN** a successful lightweight query advertises a default-branch commit not present locally in either repository and no higher-priority action is needed
- **THEN** the panel reads the list Update opens, and Update then shows in the update colour and names the repository on hover

#### Scenario: The list cannot be read
- **WHEN** the lightweight query finds a new commit but reading the list Update opens fails
- **THEN** Update does not show for that commit and no notice appears
- **AND** the panel reads the list again by itself after 30 seconds, doubling the wait after each failure up to five minutes, and shows Update once a read succeeds

#### Scenario: A newer commit while Update shows
- **WHEN** a later check finds a newer default-branch commit while Update already shows
- **THEN** Update keeps its offer and opens the list it has until the newer list is read in the background, and then offers the newer commit

#### Scenario: Workspace settings change locally
- **WHEN** local project or preference files change without a new remote default-branch commit
- **THEN** those files neither produce nor clear Update availability

#### Scenario: Background job active
- **WHEN** startup or a periodic check becomes due while any job is queued or running
- **THEN** no remote check or list read starts until the panel is idle, and a job that starts stops a list read no open dialog waits for, so no background remote query or fetch overlaps it

#### Scenario: Remote unavailable
- **WHEN** a remote query times out, fails authentication or cannot connect
- **THEN** it ends silently without prompting, fetching, altering files or blocking the page and does not claim a successful fresh check

#### Scenario: No new remote commit
- **WHEN** the remote default-branch tip is already contained in local history or both roles resolve to the same checkout
- **THEN** existing local commits do not cause a false update indication and the identical checkout is queried only once per check

#### Scenario: Start immediately after successful Update
- **WHEN** an explicit Update proves the advertised commits are included locally and the person starts an app before another passive check succeeds
- **THEN** the previous offer does not reappear for those commits
- **AND** an offer for a repository the Update did not prove is not cleared by the other repository's success; when the Update moved a repository, that offer stays hidden until the check that follows the Update reads its list again

#### Scenario: A new remote commit after Update
- **WHEN** the next successful passive check finds a new default-branch commit after Update
- **THEN** the shared status bar can offer Update again under the normal maintenance priority

### Requirement: Review what Update brings

Choosing Update SHALL open its dialog on a plain list of what Update would apply, read with Git alone, grouped Core then Workspace, each change with its pull request number, name and folded details. Only a checkout with changes, or one that could not be read, SHALL be listed. A primary Update, with no tooltip, SHALL start the update, and Cancel SHALL appear only while it runs. Update in the status bar SHALL open on the list read before it showed, at once.

#### Scenario: Opening from the status bar

- **WHEN** the person clicks Update in the status bar
- **THEN** the dialog opens at once on the list read before Update showed, with no checking step, titled with the count over "Checked origin" and how long ago that read was
- **AND** it reads origin again behind the list and redraws it from that read, and a read that fails leaves the list as it was

#### Scenario: Changes are coming

- **WHEN** the person chooses Update with no list read, such as from a maintenance link, and either checkout is behind origin's default branch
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
- **AND** the panel log records no error for the read it stopped, while a read that fails on its own is still logged

#### Scenario: Nothing new

- **WHEN** both checkouts match origin's default branch and no earlier update is unfinished
- **THEN** the dialog says it is already up to date, lists no checkout and offers only Close

#### Scenario: Origin cannot be read

- **WHEN** neither checkout can be read
- **THEN** the dialog says it could not check, keeps the last list's changes under a warning and offers only a primary Retry
- **AND** when only one checkout cannot be read, it keeps Update, adds Retry, lists that checkout with its warning and does not pin it
