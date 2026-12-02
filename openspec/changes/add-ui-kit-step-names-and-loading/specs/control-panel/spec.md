## MODIFIED Requirements

### Requirement: Hands input display label

The Apps Input dropdown SHALL display Hands for the existing hand-input option where Hand input runs on the app's platform. Its summary SHALL say Hands when Hands is the only choice and count several choices. Its stored value SHALL remain `hand`; existing app settings and provider resolution SHALL remain compatible.

#### Scenario: Existing app uses hand input
- **WHEN** an app whose settings include `hand` opens in Apps on a platform where Hand input runs
- **THEN** the dropdown option says Hands, the summary says Hands or counts it among several choices, and selecting it still saves `hand`

#### Scenario: Hand provider unavailable
- **WHEN** Apps shows an app whose saved inputs include `hand` on a platform where Hand input does not run
- **THEN** Hands is neither listed nor named in the summary, no unavailable explanation is shown, and saving other input choices keeps `hand` in the saved inputs

#### Scenario: Busy dropdown
- **WHEN** a dropdown shows its busy spinner while a choice saves
- **THEN** the spinner is vertically centred in the dropdown button

## ADDED Requirements

### Requirement: Interrupted component rebuild recovers

An application component or embedded operation lock whose recorded process is no longer running SHALL count as left by an interrupted run: readers SHALL report that Rebuild is needed without changing it, and Rebuild or Retry SHALL remove it if unchanged and continue. A lock held by a running process, or one that cannot be read, SHALL stay untouched; the error SHALL fit one line and the job output SHALL say what to do.

#### Scenario: Panel stopped during a component rebuild
- **WHEN** Rebuild runs after a panel was stopped while rebuilding application components
- **THEN** it removes the leftover lock, notes that in its output and finishes the rebuild

#### Scenario: Lock held or unreadable
- **WHEN** another running process holds the lock, or the lock cannot be read
- **THEN** the lock stays untouched, the one-line error says to wait and Retry or to read the output, and the output names the lock file to delete before Retry

### Requirement: Run rates show once the run has started

The header fps and Hz meters SHALL read – while no app runs and SHALL stay – when a run starts until the app has drawn frames steadily for one second, never showing the previous run's or warm-up values. Hz SHALL also wait for hand tracking to run; failed hand states SHALL still show at once.

#### Scenario: Starting an app
- **WHEN** an app starts after a previous run and first reports warm-up rates
- **THEN** both meters read – until it has drawn steadily for a second, then show its current rates

### Requirement: Saved settings lock with the run

While an app runs, its saved settings and their dropdowns SHALL be locked, and they SHALL unlock as soon as it stops. A locked field SHALL never send a save. A rejected save SHALL name the setting and the reason in one sentence instead of a generic "invalid settings".

#### Scenario: Choosing a display after a run
- **WHEN** an app has stopped and the user chooses another Display
- **THEN** the field is unlocked and its choice saves, never an empty display

#### Scenario: Rejected setting
- **WHEN** the server rejects a saved setting
- **THEN** the Not saved toast names it and why, such as "Display must be a provider name"
