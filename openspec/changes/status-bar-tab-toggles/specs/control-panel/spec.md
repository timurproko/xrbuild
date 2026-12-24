## MODIFIED Requirements

### Requirement: Activity console on every page

Each page with the status bar SHALL use its left-hand Jobs, Logs, Debug and available contributed tabs as the only drawer switcher. Each tab SHALL open its view in the full-width drawer above the bar, or collapse it if active. The drawer SHALL resize from its top edge between 160 pixels and 70% of the window, close with Esc or its Hide chevron, and remember its height, tab, open state and tab order. Apps SHALL have no activity column.

#### Scenario: Opening from the status bar
- **WHEN** the person clicks Logs on Apps, Hands or Cameras
- **THEN** the drawer opens on Logs above the status bar, and clicking Logs again closes it
- **AND** only the open view is marked active in the status bar, with no active highlight when closed

#### Scenario: The drawer identifies its view without repeating the switcher
- **WHEN** the drawer opens or switches views, including through a job link or restored selection
- **THEN** the former tab row shows just the active title, such as JOBS, in the same uppercase tab-label typography, without a blue underline, interactive label or other tabs
- **AND** the current view's counters, filters and end controls remain in the drawer header

#### Scenario: Keyboard and accessible selection
- **WHEN** the person reaches the console tabs by keyboard
- **THEN** a single named status-bar tablist has one tab stop, each tab identifies its labelled panel, and the selected tab matches the visible panel
- **AND** Left and Right follow the visible order, Home and End reach its ends, and Enter or Space activates the focused item like a click
- **AND** dismissing the drawer from within it returns focus to the corresponding status-bar tab

#### Scenario: Jobs and errors waiting
- **WHEN** jobs are queued or running, or an error line arrives while Logs is not shown
- **THEN** Jobs shows how many are active and Logs shows a red dot until the Logs tab is seen

#### Scenario: Job link
- **WHEN** a page opens with `?job=` naming a retained job
- **THEN** the drawer opens on Jobs with that job's output expanded and in view, letting its state through the state filter

#### Scenario: Reordered tabs
- **WHEN** the person drags Jobs after Debug in the status bar with the drawer open or closed
- **THEN** the default built-in order becomes Logs, Debug, Jobs without toggling the drawer or switching views
- **AND** all pages in this browser keep the new order after reload, independently of Settings tabs and maintenance actions

#### Scenario: Empty tabs
- **WHEN** a tab has nothing to show, such as no jobs yet
- **THEN** one short plain note sits centred in the drawer, with no box around it

#### Scenario: Toolbar end
- **WHEN** Jobs or Logs is shown
- **THEN** the toolbar ends with Clear (an X) right before Hide (a chevron), all one shared height

#### Scenario: Content under the drawer
- **WHEN** the console opens or resizes while the workspace or current tab has overflow
- **THEN** the workspace and active drawer tab scroll independently without adding a document scrollbar
- **AND** closing the drawer restores ordinary page scrolling at the previous position where possible

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left, followed by the console tabs, with the maintenance chips and labels at its right end. More SHALL open a menu containing Rebuild all and, only when needed, Restart, then a separator and a checkbox per console tab. An unavailable action SHALL be disabled with its reason. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** More stays in place; Restart is offered inside it or the highest-priority needed Rebuild or Update label appears at the bar's right end

#### Scenario: Sides of the bar
- **WHEN** a page shows the status bar with Rebuild needed
- **THEN** it reads More, Jobs, Logs, Debug and any contributed tab from the left, and Rebuild ends at the standard right page inset

### Requirement: Restarts are quiet

No panel restart path (manual Restart from More, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away, one status-bar label reading `Reloading` SHALL appear at the bar's right end, and the page SHALL stay visible, scrollable and readable. A restart that would stop a running app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready and the label clears without an inline Restart badge
- **AND** the label uses the console labels’ text size, with a square spinner sized to one em

#### Scenario: Reloading takes the maintenance item's place
- **GIVEN** the status bar shows Update with its dot and label
- **WHEN** the panel restarts and the bar shows Reloading instead
- **THEN** the spinner is on the dot's centre line and the Reloading text ends where the Update label did

## ADDED Requirements

### Requirement: Status bar tab checkboxes

Each console tab's checkbox in More SHALL show or hide that tab in the status bar on every page, in the bar's tab order. Every tab, a newly contributed one too, SHALL start shown, and the choice SHALL be kept in this browser across reloads. A hidden tab SHALL keep its place in the saved tab order. Hiding the tab the open drawer shows SHALL close the drawer.

#### Scenario: Hiding a tab
- **WHEN** the person opens More and unticks Debug
- **THEN** Debug leaves the status bar while More stays open with Debug unticked
- **AND** after a reload, or on another page, Debug is still hidden and unticked

#### Scenario: Showing it again
- **GIVEN** the person dragged Jobs after Debug and then hid Debug
- **WHEN** they tick Debug again
- **THEN** the bar reads Logs, Debug, Jobs

#### Scenario: A newly contributed tab
- **WHEN** Recordings is contributed for the first time
- **THEN** it shows in the bar and its checkbox in More is ticked

#### Scenario: Hiding the open tab
- **WHEN** the drawer shows Logs and the person unticks Logs
- **THEN** the drawer closes; hiding a tab the drawer does not show leaves it open on its view

#### Scenario: Keyboard with the current tab hidden
- **WHEN** the console's current tab is hidden
- **THEN** the first shown tab is the status-bar tablist's one tab stop
