## RENAMED Requirements

- FROM: `### Requirement: Locked surfaces while components are pending`
- TO: `### Requirement: Publish and Build stay drawn while components are pending`
- FROM: `### Requirement: Publish and Build lock while an app runs or a rebuild is pending`
- TO: `### Requirement: Publish and Build lock while an app runs`

## MODIFIED Requirements

### Requirement: Publish and Build stay drawn while components are pending

While components need a rebuild, Publish and Build SHALL keep their content drawn with the last known values, and earlier builds SHALL stay usable. Only Build, Publish, Activate, the Live version and Unpublish SHALL be disabled until the rebuild, with a tooltip saying so, and a Rebuild toast SHALL offer it. Lower Settings SHALL keep the current Run platform's sections. The toast SHALL hide while rebuild or update is queued or running and return only if rebuild is still needed.

#### Scenario: Plugin changed
- **WHEN** application components need a rebuild and Build is selected
- **THEN** Build keeps its platforms, package title, version and Builds list, Build is disabled with the tooltip "Build is available after the rebuild.", and a toast offers Rebuild

#### Scenario: Rebuild already running
- **WHEN** a rebuild starts while Build waits for it
- **THEN** the toast closes and only returns if the rebuild ends with components still unready

#### Scenario: Locked Build on a Headset choice
- **WHEN** Build waits for a rebuild with Headset as the Build target while Browser is the Run platform
- **THEN** Build keeps its choice and the lower Settings card continues to show applicable Browser settings

#### Scenario: Publish while a rebuild is pending
- **WHEN** application components need a rebuild and Publish is selected
- **THEN** Publish keeps its publisher, address and Live list, and Publish is disabled with the tooltip "Publish is available after the rebuild."

### Requirement: Rebuild stays in the status bar

While Publish and Build wait for a rebuild, Rebuild SHALL remain needed in the status bar after the rebuild toast is closed, subject to the maintenance priority.

#### Scenario: Closing the Rebuild toast
- **GIVEN** plugin services changed and Build waits for a rebuild, with no Restart needed
- **WHEN** the person closes the Rebuild toast
- **THEN** the status bar still shows Rebuild, and pressing it starts the rebuild

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes without a Restart needed failure, and the panel either loads the changed plugin services in place or restarts by itself behind the `Reloading` label when they cannot be swapped

### Requirement: The Rebuild needed toast follows the status bar's Rebuild

The Rebuild needed toast of a Publish or Build waiting for a rebuild SHALL appear only once the status bar shows Rebuild, never before it. When the bar starts showing Rebuild while the selected app waits for a rebuild, the toast SHALL appear then.

#### Scenario: Saving a plugin setting that needs a rebuild

- **GIVEN** the selected app shows Build on the Plugins page and the person saves a plugin setting after which the host needs a rebuild
- **WHEN** the page learns a rebuild is needed before the status bar shows Rebuild
- **THEN** no Rebuild needed toast appears until the status bar shows Rebuild, and the toast appears once it does

#### Scenario: Rebuild hidden by a higher priority

- **GIVEN** Build waits for a rebuild while the status bar shows Restart instead of Rebuild
- **WHEN** Restart is no longer needed and the bar shows Rebuild
- **THEN** the Rebuild needed toast appears after the bar shows Rebuild

### Requirement: Publish and Build lock while an app runs

The workflow card SHALL show the content of Publish and Build disabled and unreachable while an app runs. A pending component rebuild SHALL NOT replace that content with a notice.

#### Scenario: An app is running

- **WHEN** an app runs and the Publish or Build tab is shown
- **THEN** its content stays visible, its fields and actions cannot be used, and its tooltip says to stop the running app

#### Scenario: A rebuild is pending

- **WHEN** components need a rebuild and the Publish or Build tab is shown
- **THEN** the tab shows its fields as otherwise, and only its actions wait for the rebuild

### Requirement: Design is a component library

`/design` SHALL be one component library of 80 pages with a sidebar tab per section: Components (Tokens, Actions, Forms, Navigation, Overlays, Feedback, Layout, Data) and Samples (Modals, Settings, Apps, Hands, Shell). Page names SHALL be one or two words, and no file, label or heading SHALL contain the word "React". Rows SHALL be compact, show the name only and start at their group heading's left edge. Every page SHALL be one file registered in one list that the sidebar and the tests read.

#### Scenario: Names only
- **WHEN** the sidebar is displayed
- **THEN** its Components and Samples tabs each list only their own pages under their groups, the tokens first under Components, with names of one or two words and no tag

#### Scenario: Rows line up with their heading
- **WHEN** a group of pages is displayed
- **THEN** each row's name starts at the same left edge as the group's heading, with no indentation

### Requirement: A library page shows one component and is addressed by its id

Each library page SHALL show its name, a one-line description and where it is used, and SHALL NOT repeat its group above its name. Its variants and its Usage example SHALL be drawn by the component itself. A page SHALL be addressed as `/design?page=<id>` and open on its section's tab, and an old `/design?case=<case>` link SHALL open the nearest page.

#### Scenario: Open a page
- **WHEN** the person opens `/design?page=tabs`
- **THEN** the Tabs page is shown on the Components tab, selected in the sidebar, starting at its name, with a tile for each tab variant

#### Scenario: Old case link
- **WHEN** the person opens `/design?case=dialogs&state=progress`
- **THEN** the Job progress page is shown

### Requirement: The library search is the Apps search bar

The library sidebar's search SHALL behave as the Apps search: a search button at the end of the tab row opens the field in place of the tabs, the close button or Escape closes it, and Enter opens the first match and closes it. While a query is set, the sidebar SHALL list only the matching pages of every section under their groups, and say so when none match.

#### Scenario: Search and open
- **WHEN** the person opens the search, types `slider` and presses Enter
- **THEN** the Slider page opens on the Components tab and the search closes

#### Scenario: Search across sections
- **WHEN** the person types `dialog`
- **THEN** the sidebar lists Dialog and Progress dialog under Overlays, and Ask dialog and Error dialog under Modals

### Requirement: AI tab layout and note

Tokens per call and Calls per minute SHALL share one settings column as compact number fields. While an AI provider is ready the AI tab SHALL show no note under its fields. While none is ready it SHALL show, in place of its controls, one row reading Not configured with a small Configure button that opens the Plugins page with the Agents plugin selected. A problem reading or saving the AI settings SHALL sit under the fields, as wide as them.

#### Scenario: A provider is ready

- **WHEN** an app's AI tab is shown and an AI provider is ready
- **THEN** Tokens per call and Calls per minute sit side by side in one column and no note follows the fields

#### Scenario: No provider is ready

- **WHEN** an app's AI tab is shown and no AI provider is ready
- **THEN** the tab shows one row reading Not configured with a small Configure button
- **AND** it shows no Allow AI, Provider, Model, Tokens per call or Calls per minute control, and the app's saved AI settings stay as they are

#### Scenario: Configure

- **WHEN** a person presses Configure on the Not configured row
- **THEN** the Plugins page opens with the Agents plugin selected

#### Scenario: A read is refused

- **WHEN** the panel refuses to read an app's AI settings
- **THEN** the AI tab keeps its controls, disabled, and shows the panel's reason under them, as wide as the fields
- **AND** the next read that succeeds removes the reason and enables the controls

### Requirement: The AI tab stays drawn while it reads

An app's AI tab SHALL keep its controls and last known values when the Apps page redraws its settings cards, and SHALL change only when a read answers differently. Before its first answer it SHALL show the same controls disabled, with Provider and Model reading Refreshing, and never a placeholder line.

#### Scenario: Apps page redraws

- **WHEN** the Apps page redraws while an app's AI tab is shown and the AI settings and providers are unchanged
- **THEN** the AI tab shows the same controls and values throughout, with no loading state

#### Scenario: A provider stops being ready

- **WHEN** the Apps page redraws after the last ready AI provider loses its key
- **THEN** the AI tab shows the Not configured row in place of its controls

#### Scenario: Plugin services are away

- **WHEN** the Apps page redraws while the panel reloads its plugin services or waits for a rebuild to load them
- **THEN** the AI tab keeps the controls, values and providers it showed before, and does not show the Not configured row

#### Scenario: First read

- **WHEN** an app's AI tab opens before its first read answers
- **THEN** Allow AI, Provider, Model, Tokens per call and Calls per minute show disabled, with Provider and Model reading Refreshing

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left, followed by the console tabs, with the maintenance chips and labels at its right end. More SHALL open a menu containing, only when needed, Restart, then a separator, a checkbox per console tab, a second separator and last Rebuild all, so Rebuild all stays in the same place as the list of tabs grows. An unavailable action SHALL be disabled with its reason. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu

#### Scenario: Rebuild all below the tabs
- **WHEN** the person opens More
- **THEN** a separator line sits between the last tab checkbox and Rebuild all

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** More stays in place; Restart is offered inside it or the highest-priority needed Rebuild or Update label appears at the bar's right end

#### Scenario: Sides of the bar
- **WHEN** a page shows the status bar with Rebuild needed
- **THEN** it reads More, Jobs, Logs, Debug and any contributed tab from the left, and Rebuild ends at the standard right page inset

### Requirement: Module navigation paints its shell independently

Apps, Plugins, Settings, Hands, Debug, Calibration and Design SHALL share Loading feedback delayed by 400ms until critical content and required resources settle. Pending content SHALL retain layout while hidden and inert, and the page SHALL show no scrollbar meanwhile. Only title and usable page menu SHALL remain in pending headers. Independent background scans SHALL not gate Apps. Errors, overlapping views and page exit SHALL clean up loading state.

#### Scenario: Delayed module data
- **WHEN** a person follows a module menu link while its content request is delayed
- **THEN** the header remains visible and usable, Loading appears only after the shared delay, and other header controls return after readiness

#### Scenario: Font service unavailable
- **WHEN** remote fonts are slow or unavailable during module navigation
- **THEN** the header paints with fallback fonts while Loading waits for required resources, including non-lazy images and fonts, and settled failures do not leave it stuck

#### Scenario: Fast content
- **WHEN** content and resources become ready before the threshold
- **THEN** Loading never appears

#### Scenario: Slow content or resources
- **WHEN** either content initialization or required resources remain pending beyond the threshold
- **THEN** Loading appears and remains until both are ready, rather than using a fixed display timeout

#### Scenario: Hidden content taller than the window
- **WHEN** Loading shows over pending content that is taller than the window
- **THEN** the page shows no scrollbar, and its scrollbar returns when the page shows

#### Scenario: Overlapping views and exit
- **WHEN** a newer view begins before an older one settles, or the page exits
- **THEN** older completion cannot clear newer loading and exit cancels delayed feedback

## ADDED Requirements

### Requirement: The app card keeps its last known values while plugin services reload

While the panel reloads its plugin services, or a problem leaves them empty, the Apps page SHALL keep each app's last complete packaging and publication facts, including after the page reloads, and SHALL change them only when a complete answer differs. Only Build and Publish SHALL wait, disabled and saying Refreshing, until the services return.

#### Scenario: Plugin services reload
- **GIVEN** a Station app shows Build with Station, Desktop and Headset, Embedded, its package title and version, and two builds
- **WHEN** the panel reloads its plugin services and announces the change
- **THEN** the card keeps the Publish tab, the three platforms, Embedded, the title, version and both builds, and Build is disabled with the tooltip Refreshing until the services return

#### Scenario: Page reopened during a reload
- **GIVEN** the page has shown the app's card once
- **WHEN** the page is reopened while the plugin services are still absent
- **THEN** it shows the same tabs, platforms, title, version and builds as before

### Requirement: A library page holds its blocks in one card of tabs

Under its description a library page SHALL hold its blocks in one card as tabs: Variants, one tile with a short label for each variant; Tokens, the tables of the tokens the page lists; and Usage, the component's import and smallest use. The card SHALL show one block at a time, open on its first tab and leave out a tab the page has no content for.

#### Scenario: Show how to use it
- **WHEN** the person chooses the Usage tab of a page's card
- **THEN** the card shows the import, the code and the live example in place of the tiles

#### Scenario: A page of tokens
- **WHEN** the person opens the Spacing page
- **THEN** its card has Tokens and Usage tabs, with no Variants tab, and shows the token tables

#### Scenario: A page with variants and tokens
- **WHEN** the person opens the Typography page
- **THEN** its card has Variants, Tokens and Usage tabs and shows the variant tiles
