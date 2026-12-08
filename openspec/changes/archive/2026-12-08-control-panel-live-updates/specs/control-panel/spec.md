## MODIFIED Requirements

### Requirement: Project header gear menu

The project header SHALL show a gear icon on the right that opens a menu with Export ZIP… and Open JSON…. Open JSON… SHALL keep the previous manifest action. Export ZIP… SHALL run as a background job and open the output folder when it succeeds.

#### Scenario: Export from the header
- **WHEN** an app is selected and the person chooses Export ZIP… in the gear menu
- **THEN** an export job starts, its log is shown, and the output folder opens on success

#### Scenario: Menu labels
- **WHEN** the person opens the gear menu
- **THEN** its items read Export ZIP… and Open JSON…, each ending in an ellipsis because it opens more

## ADDED Requirements

### Requirement: Workspace Run presets

The panel SHALL keep Run presets in a workspace store and show one Run preset state in a RUN section on every tab. Editing a preset's value SHALL make it a Custom value until Save preset overwrites the preset explicitly. The last preset SHALL be deletable, and deleting the preset in use SHALL keep its values as Custom. Build SHALL package from the chosen preset.

#### Scenario: Edit a preset value
- **WHEN** the person changes a value of the preset in use
- **THEN** the section shows Custom, checked like a selected preset, and the preset itself is unchanged until Save preset

#### Scenario: Delete the preset in use
- **WHEN** the person deletes the preset the app uses
- **THEN** the app keeps its values as Custom and keeps running with them

#### Scenario: Build from a preset
- **WHEN** the person builds a package
- **THEN** the package carries the values of the Run preset the Build tab shows

### Requirement: Run keeps the current tab

Pressing Run in the header SHALL start the app on the Run tab's platform and preset without moving the card off Build or Publish. A run from Build on a Build-only platform SHALL save the Run platform for the run, show the Build tab throughout, and give Build its own platform back when the run ends. A run SHALL start only once every platform save in progress has landed.

#### Scenario: Run from Build
- **GIVEN** the Build tab shows a Build-only platform such as Station or Headset
- **WHEN** the person presses Run
- **THEN** the run uses the Run tab's platform, Build stays selected, and Build shows its own platform again after the run

#### Scenario: Run from Publish
- **WHEN** the person presses Run on the Publish tab
- **THEN** the run starts and Publish stays selected

#### Scenario: Platform just chosen
- **WHEN** the person presses Run while a platform choice is still being saved
- **THEN** the run starts after that save and reads the platform the Run tab shows

### Requirement: Queued conflicting jobs

A job that conflicts with an active job SHALL wait in a queue instead of being refused, start by itself in order, show Queued and be cancellable. Repeating a queued job SHALL attach to it. A queued job that needs a failed or cancelled job's output SHALL fail naming that job. Update, desktop setup and cache maintenance SHALL still refuse while they conflict.

#### Scenario: Build during a build
- **WHEN** the person starts Run, Build, Rebuild, Export or Publish while a conflicting job runs
- **THEN** the new job shows Queued and starts when the active job ends

#### Scenario: Repeat a queued job
- **WHEN** the person repeats a job that is already queued
- **THEN** the panel attaches to the queued job instead of queuing a second one

#### Scenario: Dependency failed
- **WHEN** a job a queued job depends on fails or is cancelled
- **THEN** the queued job fails with that job's name

### Requirement: Per-app scene cursor settings

Settings SHALL show a MOUSE section for an app whose inputs include the mouse, with a Cursor dropdown, a Dot switch beside Ring and a Scale from 1 to 5. The choice SHALL be saved per app, reach Run and preview, apply live to a running app within about a second, and be packaged into the host config for Build and Export. A Build on a WebXR platform SHALL show no MOUSE section.

#### Scenario: Ring with dot
- **WHEN** the person chooses Ring and turns Dot on
- **THEN** the app's cursor is saved as `ring-dot`, and choosing Ring again later remembers the dot

#### Scenario: Live change
- **WHEN** the person changes Cursor, Dot or Scale while the app runs from the panel
- **THEN** the running app shows the new cursor within about a second without a restart

#### Scenario: Headset build
- **WHEN** the Build tab shows a WebXR platform
- **THEN** Settings has no MOUSE section and the package carries no cursor

### Requirement: Collapsed Settings shows sections as tabs

Collapsed Settings SHALL show its sections as tabs, one at a time, in a saved order; the expanded view SHALL stack the sections in that same order with dividers after the first. Publish and Run SHALL show their own full set of sections whatever Build platform came before. Only the chevron SHALL toggle a collapsible header.

#### Scenario: Reorder tabs
- **WHEN** the person reorders the Settings tabs and reloads
- **THEN** the tabs and the stacked sections keep the new order

#### Scenario: Publish after a Headset build
- **WHEN** the person goes from Build on Headset to Publish
- **THEN** Publish shows the Run tab's platform with its full set of sections

### Requirement: Summary chips beside a dropdown

Status chips beside a dropdown SHALL stay on one line centred on the dropdown as rendered. Chips that do not fit SHALL fold into a … chip whose tooltip shows every label as the row's own chips, kept inside the card. Chips SHALL not light up or open their dropdown.

#### Scenario: Too many labels
- **WHEN** a dropdown's chips do not fit on one line
- **THEN** a … chip appears and its tooltip shows every label

### Requirement: Packaged version asks before replacing

Building a version that is already packaged SHALL ask Cancel or Delete, with Cancel focused so Enter never deletes. Delete SHALL remove that package and continue the same build; a locked package SHALL fail the job with the reason.

#### Scenario: Same version again
- **WHEN** the person builds a version that already has a package and chooses Delete
- **THEN** the old package is removed and the build goes on

#### Scenario: Enter on the question
- **WHEN** the person presses Enter on the question
- **THEN** the build is cancelled and nothing is deleted

### Requirement: Job dialogs describe their activity

A job dialog SHALL describe the running activity as a sentence, group each activity's progress under one log header with fixed columns, and state a failed job's short failure summary while the full error stays on the log's FAILED line. Retry SHALL be offered only after a failed or cancelled job.

#### Scenario: Failed job
- **WHEN** a job fails
- **THEN** its description is the short failure summary and Retry is offered

#### Scenario: Successful job that needs a restart
- **WHEN** a job succeeds and asks for a restart
- **THEN** the dialog offers no Retry

### Requirement: Setup is never a plain disabled button

While a packager's tools are first checked, the Build tab SHALL show a busy Checking… button with a spinner, a tooltip reachable by keyboard saying why, and a short hint. A re-check of a packager last known to need setup SHALL keep Setup pressable, open the remembered checklist at once, and update it when the check lands.

#### Scenario: First check
- **WHEN** an app's packager tools are checked for the first time
- **THEN** the button reads Checking… with a spinner, its tooltip says Setup or Build is ready when the check is done, and a hint shows below

#### Scenario: Re-check after setup was required
- **WHEN** the person presses Setup while a re-check is still running
- **THEN** the checklist opens at once with the remembered steps and stays open when the check answers

### Requirement: Menus paint above overlay scrollbars

Menus, submenus and dropdown lists SHALL open in the top layer, above the overlay scrollbars and every other layer, keeping their placement at the pointer or anchor.

#### Scenario: Row menu over the Apps list scrollbar
- **WHEN** the person opens an app's context menu next to the Apps list scrollbar in a small window
- **THEN** the menu, not the scrollbar, lies under every point where they overlap, and its Favicon submenu paints above it

### Requirement: Switch states

A usable switch SHALL have a white thumb whether off or on; only a disabled switch SHALL fade, uniformly, keeping its white thumb, so the four states off, on, disabled off and disabled on are distinct.

#### Scenario: Disabled switch
- **WHEN** a switch is disabled
- **THEN** it fades as a whole and its thumb stays white

### Requirement: Development snapshots never offer Update

An isolated development snapshot SHALL never offer Update, even when the background check sees new commits.

#### Scenario: New commits upstream
- **WHEN** the background check finds new commits while the panel runs a development snapshot
- **THEN** the status bar offers no Update

### Requirement: Manifest saves survive a held rename

A manifest save SHALL retry a briefly held Windows rename, and a long toast message SHALL scroll inside a toast of normal height.

#### Scenario: Rename briefly held
- **WHEN** another process holds the manifest for a moment during a save
- **THEN** the save retries and succeeds without an error toast
