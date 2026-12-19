## MODIFIED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without reloading the page once its replacement loads. Changed page files SHALL swap the page once idle, preserving its view and using the quiet-restart label without restarting the server. A failed stylesheet swap SHALL retain the existing Restart fallback. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had and the existing status-bar Restart becomes needed

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the page swaps automatically with the reload label, without restarting the server

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the page waits while the job is starting and swaps after interaction is idle

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** an open dialog delays the swap, and typed input remains intact after it

#### Scenario: Change detection stays shared
- **WHEN** a panel browser asset changes in developer mode
- **THEN** existing stream listeners still receive the asset-change signal, which the reload client uses for stylesheet replacement or an idle page swap

#### Scenario: Stylesheet not loaded on this page
- **WHEN** a changed stylesheet has no matching loaded link or import
- **THEN** the existing status-bar Restart becomes needed rather than silently dropping the change

#### Scenario: Pending files survive status refreshes
- **WHEN** server freshness polling or an Apps state push reports no server restart needed after an unswapped browser asset changes
- **THEN** the current document's browser-asset Restart flag remains set

#### Scenario: Explicit Restart loads fresh assets
- **WHEN** a server-code change requires Restart while browser page assets are also pending
- **THEN** the explicit Restart still restarts the server and loads the fresh assets

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified

