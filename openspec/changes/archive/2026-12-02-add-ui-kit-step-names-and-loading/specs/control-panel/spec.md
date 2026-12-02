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

Every panel page SHALL show a status bar along the bottom with Restart, Rebuild and Update at its left, in that order, and not in the menu or header. Each SHALL show only while needed, in its own colour with the reason on hover; while needed but blocked by other work it SHALL show disabled with that reason. Restart SHALL hide while Rebuild is needed, and a successful Rebuild SHALL restart the panel by itself when a restart is needed.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the left side of the bar is empty, keeping its height and the console items on the right

#### Scenario: Rebuild needed
- **WHEN** host sources changed
- **THEN** Rebuild shows in its colour with Host sources changed on hover, Restart is hidden, and clicking Rebuild runs it

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Blocked by other work
- **WHEN** an Update runs while Restart is needed
- **THEN** Restart shows disabled with "Update in progress" on hover, and comes back when the Update ends

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Activity console on every page

Every page with the status bar SHALL offer Jobs, Logs and Debug at the bar's right. Each SHALL open a full-width console drawer above the bar on that tab; the open tab's item SHALL close it. The drawer SHALL resize from its top edge between 160 pixels and 70% of the window, float over the page, close with Esc or its Hide chevron, and remember its height, tab, open state and tab order, which the items follow. The Apps page SHALL have no activity column.

#### Scenario: Opening from the status bar
- **WHEN** the person clicks Logs on Apps, Hands or Cameras
- **THEN** the drawer opens on Logs above the status bar, and clicking Logs again closes it

#### Scenario: Jobs and errors waiting
- **WHEN** jobs are queued or running, or an error line arrives while Logs is not shown
- **THEN** Jobs shows how many are active and Logs shows a red dot until the Logs tab is seen

#### Scenario: Job link
- **WHEN** a page opens with `?job=` naming a retained job
- **THEN** the drawer opens on Jobs with that job's output expanded and in view, letting its state through the state filter

#### Scenario: Reordered tabs
- **WHEN** the person drags Jobs after Debug in the drawer
- **THEN** the status bar shows Logs, Debug, Jobs, and every page keeps that order after a reload

#### Scenario: Empty tabs
- **WHEN** a tab has nothing to show, such as no jobs yet
- **THEN** one short plain note sits centred in the drawer, with no box around it

#### Scenario: Toolbar end
- **WHEN** Jobs or Logs is shown
- **THEN** the toolbar ends with Clear (an X) right before Hide (a chevron), all one shared height

#### Scenario: Content under the drawer
- **WHEN** the drawer opens over page content that does not fit above it
- **THEN** the page scrolls just far enough to bring its last content above the drawer, and a page that already fits gains no scroll

### Requirement: Inverted activity filters

Every chip group in the console (job states; log sources App, Hands, Jobs, Panel and plugin debug output; log levels) SHALL select rather than hide: with no chip selected everything shows; selected chips show only their items, OR within a group and AND across groups. Selected chips SHALL look pressed and coloured, unselected neutral, with counts always visible. Each group's selection SHALL be remembered.

#### Scenario: Selecting levels
- **WHEN** no level is selected and the person selects Errors, then Warnings, then deselects Errors
- **THEN** the list shows everything, then only errors, then errors and warnings, then only warnings

#### Scenario: Across groups
- **WHEN** Warnings and the Hands source are selected
- **THEN** only Hands warnings show

#### Scenario: Job states
- **WHEN** the person selects Failed in Jobs
- **THEN** only failed jobs show, and the selection survives a reload

#### Scenario: Chip order
- **WHEN** the console shows Jobs or Logs
- **THEN** job chips read Queued, Running, Done, Cancelled, Failed; log chips read App (with the app's dev server lines), Hands, Jobs, Panel, then Messages, Warnings, Errors

### Requirement: Hand events in the activity console

The panel SHALL keep an in-memory history of up to 1000 short lines (source, level info, warn or err, and text), list it at `GET /api/activity`, accept same-origin lines at `POST /api/activity` for known sources only, clear it at `POST /api/activity/clear` and stream each new line as an `activity` event. The same line twice in a row for a source SHALL be kept once. Hand sessions SHALL record their lines there.

#### Scenario: Session lines
- **WHEN** a Hands session starts, runs and stops
- **THEN** Logs on every page shows, under Hands, a starting line, a running line naming the provider and a stopped line

#### Scenario: Opening from Hands
- **WHEN** the person opens Logs from the Hands page
- **THEN** only the Hands source is selected for that opening, and the saved selection on other pages is unchanged

#### Scenario: Refused line
- **WHEN** another origin posts a line, or a line names an unknown source or level
- **THEN** the panel refuses it and the history is unchanged

### Requirement: Console Debug shows the running app

The console's Debug tab SHALL show the running app's live widgets for its chosen profile on any page, whatever app is selected, with its profiles as single-choice chips centred in its toolbar, like the filter chips, and no switch. With nothing running, Apps SHALL offer the selected app's profile and the tab SHALL show one centred note.

#### Scenario: Nothing running
- **WHEN** no app runs
- **THEN** the tab shows "No debug yet." and no widgets

#### Scenario: Another app selected
- **WHEN** an app runs and the person selects a different app on Apps
- **THEN** the tab keeps the running app's widgets and profile

#### Scenario: Choosing a profile
- **WHEN** the person clicks the Cameras chip, or moves to it with the arrow keys and presses Enter
- **THEN** it becomes the one chosen profile chip and the widgets follow it

### Requirement: Debug overlay app setting

An app's Settings card SHALL hold a DEBUG section with one Overlay switch that decides whether the app draws the Debug overlay inside itself, saved per app in this browser. Changing it SHALL apply at once to that app while it runs and to its next launch. The console's widgets SHALL show either way. The section SHALL be hidden without the Debug module and for Browser and Headset apps.

#### Scenario: Overlay off
- **WHEN** an app runs and the person turns Overlay off
- **THEN** the running app drops its overlay, the console keeps its widgets, and the next launch carries no overlay

#### Scenario: Where it shows
- **WHEN** the selected app runs on Browser or Headset, or the Debug module is off
- **THEN** Settings shows no DEBUG section

### Requirement: Headset apps omit the Hands settings

An app's Settings card SHALL omit its Hands group (preset, status and adjustments) when the selected platform is a Headset, which tracks hands itself. Desktop, Station and Browser SHALL keep it for apps that take hand input.

#### Scenario: Headset selected
- **WHEN** a hand-input app's platform is a Headset
- **THEN** Settings shows no Hands group, and choosing Desktop, Station or Browser shows it again

### Requirement: One edge rule on every page

Every page SHALL end its content one bottom padding above the status bar. The page scrollbar SHALL run from below the header to that padding above the status bar or open drawer; a sidebar, side panel or console scrollbar SHALL stay 16px inside its content area, below any tab header. Scrolled content SHALL fade over 16px at an edge only while content is hidden past it.

#### Scenario: Scrolled to the end
- **WHEN** a page is scrolled to its end
- **THEN** its last card ends one bottom padding above the status bar and no fade shows at the bottom

#### Scenario: Sidebar below a tab header
- **WHEN** a sidebar with a tab header scrolls
- **THEN** its scrollbar starts 16px below the header, never beside it or over the page header

### Requirement: Plugin settings kept out of Settings

A plugin config field MAY be marked hidden. Settings SHALL neither show nor save a hidden field; the plugin keeps its value in its config file. The Headset toolchain fields SHALL be hidden because Headset setup writes them.

#### Scenario: Headset in Settings
- **WHEN** Settings shows the Headset plugin
- **THEN** neither Reviewed toolchain configured nor User toolchain descriptor appears, and Headset setup still turns Headset builds on

