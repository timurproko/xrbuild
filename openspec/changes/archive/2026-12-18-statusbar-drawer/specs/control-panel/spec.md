## MODIFIED Requirements

### Requirement: Activity console on every page

Each page with the status bar SHALL use its right-hand Jobs, Logs, Debug and available contributed tabs as the only drawer switcher. Each tab SHALL open its view in the full-width drawer above the bar, or collapse it if active. The drawer SHALL resize from its top edge between 160 pixels and 70% of the window, close with Esc or its Hide chevron, and remember its height, tab, open state and tab order. Apps SHALL have no activity column.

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

### Requirement: Slow plugin discovery keeps the panel usable

The panel SHALL keep the page and job status usable during plugin discovery. Read-only data SHALL remain available from independent or provisional sources, or wait for fresh services without the mutation deadline. Provisional reads and discovery-only refusals SHALL refresh automatically without a progress notice. Error messages and gated-action refusals SHALL remain unchanged. Mutations requiring fresh services SHALL remain gated and SHALL NOT be replayed automatically.

#### Scenario: Discovery runs past the deadline during Build
- **WHEN** a Build, Rebuild or package job is active and discovery is still in flight beyond the mutation deadline
- **THEN** the panel shell, the project list, the package list and Jobs remain usable and discovery does not show the generic error modal
- **AND** service-dependent execution does not use a provisional snapshot

#### Scenario: Discovery settles
- **WHEN** the current discovery check settles after a provisional response
- **THEN** the affected views refresh in place, without waiting for the job to finish
- **AND** the panel does not display Checking plugins progress in the status bar or a toast

#### Scenario: Discovery reports an error
- **WHEN** plugin discovery reports a service problem
- **THEN** the existing error notification and recovery action remain available

#### Scenario: An older server refuses a read
- **WHEN** an older panel process answers a read with a discovery-in-progress refusal
- **THEN** the browser retains the rendered page and retries the read with backoff without a progress notice

#### Scenario: An action needs fresh services
- **WHEN** a fresh-service action reaches its discovery deadline
- **THEN** the action refuses with instructions to wait and retry, without repeating the action or suggesting a restart merely for slowness

#### Scenario: Build after a refused Run setting edit
- **WHEN** an edit is refused during discovery and Run settings are still refreshing
- **THEN** the setting rolls back and Build submits the last acknowledged receipt without waiting for either refresh, subject to normal server admission
- **AND** a late recovery response cannot replace a newer completed reload

#### Scenario: An announced Run settings refresh stalls
- **WHEN** an action needs a receipt after a change notification and its Run settings refresh has not finished within the one-second wait
- **THEN** the panel uses the last acknowledged receipt for normal server validation and completing the read never replays the action
