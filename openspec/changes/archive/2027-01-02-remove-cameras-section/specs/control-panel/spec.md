# Control-panel spec delta

## MODIFIED Requirements

### Requirement: Running app control in every header

While an app run started from Apps is starting, running or stopping, the header of every panel page other than Apps SHALL show that app's name and lifecycle status and a Stop button that stops it. Debug's background run and Hands sessions SHALL NOT be shown this way; they keep stopping when their page is left. While the app runs, a page's own idle Start and status SHALL be replaced by the app's control, except a live Hands session keeps its own Stop.

#### Scenario: Switching pages while an app runs

- **WHEN** an app runs and the person opens Hands, Debug, Plugins or Settings
- **THEN** the header shows the app's status and an enabled Stop, and pressing Stop stops the app

#### Scenario: Debug background run

- **WHEN** Debug's background scene runs and the person leaves the Debug page
- **THEN** the run stops as before and no app control appears in other headers

### Requirement: Activity console on every page

Each page with the status bar SHALL use its left-hand Jobs, Logs, Debug and available contributed tabs as the only drawer switcher. Each tab SHALL open its view in the full-width drawer above the bar, or collapse it if active. The drawer SHALL resize from its top edge between 160 pixels and 70% of the window, close with Esc or its Hide chevron, and remember its height, tab, open state and tab order. Apps SHALL have no activity column.

#### Scenario: Opening from the status bar
- **WHEN** the person clicks Logs on Apps, Hands or Debug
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

### Requirement: Shared idle header-rate widgets

Apps and Hands SHALL use one shared header-rate widget and shared styling. Idle render and tracking fps values SHALL read -- in the fps label's color, with identical chip dimensions, padding, gap and font properties. Live rates SHALL read in whole numbers. Hands SHALL not depend on viewer readiness to mount it. Thresholds, tooltips and rate visibility SHALL keep their semantics. Pages without header rates SHALL not gain them.

#### Scenario: Idle Apps and Hands
- **WHEN** both pages are idle under the same viewport and theme
- **THEN** their corresponding render and tracking chips, both in fps with their icons, have exactly equal computed styling and sizes, identical value markup and -- placeholders in the fps label's color

#### Scenario: Whole-number rates
- **WHEN** a running app renders at 59.94 fps while hands track at 28.2 fps
- **THEN** the header reads 60 fps and 28 fps

#### Scenario: Live rates update
- **WHEN** current rates change without changing the displayed rate set
- **THEN** values update in the existing chip nodes without resetting hover or replacing the dock

#### Scenario: Other core page headers
- **WHEN** Debug, Plugins, Settings or Design opens
- **THEN** it retains its current header without adding an fps or Hz dock

### Requirement: Product menu loads the other sections out of sight

While the product menu is open, or when one of its items is hovered or focused, the panel SHALL ask the browser to prerender the sections a click would open (Apps, Hands and Debug, other than the page in view and sections it switches to in place) with a speculation rule, at most four pages, so a click shows a page that is already drawn. The rule SHALL stay a short time after the menu closes and then be removed.

#### Scenario: Menu opened on Apps
- **WHEN** the product menu opens on Apps
- **THEN** the browser loads Hands and Debug out of sight, never Apps itself, and a click on Hands shows the already drawn page without the Loading card

### Requirement: Sections loaded ahead stay current and fall back

A write finished in the page in view SHALL load the pages again, except posts the Hands session sends continuously and log lines, and pages loaded more than 30 seconds ago SHALL load again when the menu opens. Where the browser cannot prerender, or the tab is hidden, a restart is under way or data saver is on, the panel SHALL add no rule and a click SHALL load the section as an ordinary navigation.

#### Scenario: Write in the page in view
- **WHEN** a write finishes in the page in view while the menu is open
- **THEN** the sections are loaded again, and the Hands page's continuous session status posts do not cause that

#### Scenario: Browser without prerendering
- **WHEN** the browser cannot prerender and the menu opens
- **THEN** no speculation rule is added and a click loads the section normally
