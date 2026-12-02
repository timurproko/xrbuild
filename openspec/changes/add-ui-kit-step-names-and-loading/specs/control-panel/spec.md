## MODIFIED Requirements

### Requirement: Passive remote updates share maintenance indicators

The panel SHALL check the core and selected workspace origin default branches at startup and every five minutes while idle, without fetching, pulling or changing repository files. Newly advertised commits SHALL show the status bar's Update in its update colour, distinct from Restart and Rebuild, with the reason on hover. Clicking Update SHALL invoke the explicit Update action.

#### Scenario: Either repository has a new remote tip

- **WHEN** a successful lightweight query advertises a default-branch commit not present locally in either repository
- **THEN** the status bar's Update shows in the update colour and names the repository on hover

#### Scenario: Workspace settings change locally

- **WHEN** local project or preference files change without a new remote default-branch commit
- **THEN** those file changes neither produce nor suppress the remote-update indication

#### Scenario: Background job active

- **WHEN** startup or a periodic check becomes due while any job is queued or running
- **THEN** no remote check starts until the panel is idle and no background remote query overlaps a newly started job

#### Scenario: Remote unavailable

- **WHEN** a remote query times out, fails authentication or cannot connect
- **THEN** it ends silently without prompting, fetching, altering files or blocking the page and does not claim a successful fresh check

#### Scenario: No new remote commit

- **WHEN** the remote default-branch tip is already contained in local history or both roles resolve to the same checkout
- **THEN** existing local commits do not cause a false update indication and the identical checkout is queried only once per check

### Requirement: Short maintenance labels

Status bar maintenance items SHALL read Restart, Rebuild and Update, each in its own colour while needed, with the full reason available on hover. Progress dialog logs SHALL keep one fixed height while output streams in.

#### Scenario: Rebuild required

- **WHEN** the host must be rebuilt
- **THEN** the status bar's Rebuild shows in its colour and its hover text names why

### Requirement: Consistent header and action geometry

Headers SHALL hold no maintenance items; Design's title is followed by its right-hand case picker. Hands' preset icon SHALL share the trailing edge inset used by shared header action icons. Circled check/error icons SHALL share frames, ring dimensions and stroke weights with optically balanced inner glyphs. Shared add actions SHALL use solid borders at rest and on hover or keyboard focus.

#### Scenario: Shared header icons and maintenance
- **WHEN** Design or Hands headers are displayed
- **THEN** maintenance stays in the status bar, not the header, and the preset icon's trailing inset matches standard header actions

#### Scenario: Solid add actions
- **WHEN** a New project add action is idle, hovered or keyboard-focused
- **THEN** its border remains solid and its hover uses the same surface, neutral border and foreground as ordinary sidebar items, without changing dimensions, keyboard focus or disabled semantics

### Requirement: Capitalised status captions

Status bar maintenance items SHALL read Restart, Rebuild and Update, and every run status SHALL use the same capitalised style.

#### Scenario: Outdated panel
- **WHEN** the panel's server code changed after it started
- **THEN** the status bar's Restart shows in its colour, consistent with Running or Ready in the run control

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

### Requirement: Maintenance status bar

Every panel page SHALL show a status bar along the bottom with Restart, Rebuild and Update, in that order, and SHALL NOT list them in the navigation menu or header. Each SHALL be grey while not needed and in its own colour while needed. Its hover text SHALL be a short phrase: the action while not needed (Restart the panel), the reason while needed (Host sources changed). Clicking any of them SHALL run its action whether grey or coloured.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** all three show grey and clicking one still runs it

#### Scenario: Rebuild needed
- **WHEN** host sources changed
- **THEN** Rebuild shows in its colour with Host sources changed on hover, while Restart and Update stay grey
