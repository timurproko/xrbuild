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
