## ADDED Requirements

### Requirement: Rebuild loads changed plugin services in place

When a Rebuild changed only application components and every loaded bundled service package declares in-place reload, the panel SHALL load the new generation's packagers, publishers and panel tools without restarting, keeping every freshness and integrity check. The panel's own code, workspace-origin plugin code, installed workspace packages, native output and any failed swap SHALL still restart the panel.

#### Scenario: Publisher edited
- **GIVEN** a bundled publisher's module changed and the panel is idle
- **WHEN** the person presses Rebuild
- **THEN** the job ends without a restart, its log names the services loaded in place, the dialog says plugin code was loaded without a restart, and the publisher answers with its new code from the same panel instance

#### Scenario: Panel code changed too
- **WHEN** a Rebuild finishes after the panel's own server code also changed
- **THEN** the panel restarts by itself as before

#### Scenario: Workspace plugin code changed
- **WHEN** an executed module of a workspace-origin plugin changed and Rebuild finishes
- **THEN** the panel restarts by itself as before

#### Scenario: New code fails to load
- **WHEN** a swapped publisher's new module fails to import or its factory throws
- **THEN** the Rebuild log names the reason and the panel restarts by itself, never serving the previous generation

#### Scenario: Restart chosen by setting
- **GIVEN** `XRB_PLUGIN_RELOAD=restart`
- **WHEN** a Rebuild reloads plugin services
- **THEN** the panel restarts by itself after it, as before this change

### Requirement: A swap releases the previous generation

Before creating services from a new generation, the panel SHALL wait for status reads already started on the previous services and close every previous service that offers closing, each within a bounded time. A package that does not declare in-place reload SHALL NOT be swapped. Panel freshness SHALL judge a service loaded from a generation by that generation, not by its source folder.

#### Scenario: Localhost publisher served
- **GIVEN** the Localhost publisher serves a published app on its loopback port
- **WHEN** a Rebuild swaps it for a new generation
- **THEN** the previous server is closed and the new publisher serves the live version on the same port

#### Scenario: Undeclared package
- **WHEN** a loaded bundled service comes from a package that does not declare in-place reload and Rebuild changes components
- **THEN** the services are not swapped in place and the panel restarts by itself

#### Scenario: Close does not finish
- **WHEN** a previous service's close throws or does not finish in time
- **THEN** the panel restarts by itself after the Rebuild and the log says which service did not close

#### Scenario: Panel tool open
- **GIVEN** a bundled panel tool was started from the previous generation
- **WHEN** a Rebuild swaps plugin services
- **THEN** the tool is closed and its next request starts it from the new generation without a restart

### Requirement: Rebuild benchmark measures reload and restart

The Rebuild benchmark SHALL report, for the plugin-file case, how long the in-place plugin services reload took and, once per run, how long a panel restart takes on the benchmark workspace, so the time a reload saves is measured.

#### Scenario: Plugin file case
- **WHEN** the benchmark runs the plugin file changed case
- **THEN** its table has a plugin services reload row and the output names the panel restart time

## MODIFIED Requirements

### Requirement: Rebuild stays in the status bar
While Publish and Build are locked until a rebuild, the status bar SHALL show Rebuild, so it stays available after the Rebuild toast is closed.

#### Scenario: Closing the Rebuild toast
- **GIVEN** plugin services changed and Build shows Locked until rebuild
- **WHEN** the person closes the Rebuild toast
- **THEN** the status bar still shows Rebuild, and pressing it starts the rebuild

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes without a Restart needed failure, and the panel either loads the changed plugin services in place or shows Restarting and restarts by itself when they cannot be swapped
