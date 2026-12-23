## MODIFIED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without reloading the page once its replacement loads. Changed page files SHALL swap the page once idle, preserving its view, without restarting the server. A failed stylesheet swap SHALL retain the existing Restart fallback. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had and More offers Restart

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the page swaps automatically, without restarting the server or showing an inline Restart badge

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the page waits while the job is starting and swaps after interaction is idle

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** an open dialog delays the swap, and typed input remains intact after it

#### Scenario: Script saved again while the new page loads
- **WHEN** a panel script is saved again while the updated page is still loading in the background
- **THEN** the page that is finally shown runs the newest saved files

#### Scenario: Change detection stays shared
- **WHEN** a panel browser asset changes in developer mode
- **THEN** existing stream listeners still receive the asset-change signal, which the reload client uses for stylesheet replacement or an idle page swap

#### Scenario: Stylesheet not loaded on this page
- **WHEN** a changed stylesheet has no matching loaded link or import
- **THEN** More offers Restart rather than silently dropping the change

#### Scenario: Pending files survive status refreshes
- **WHEN** server freshness polling or an Apps state push reports no server restart needed after a stylesheet cannot be swapped
- **THEN** the current document's stylesheet Restart flag remains set

#### Scenario: Explicit Restart loads fresh assets
- **WHEN** a server-code change requires Restart while browser page assets are also pending
- **THEN** the explicit Restart still restarts the server and loads the fresh assets

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified

### Requirement: Panel-initiated document reload retains the visible workspace

When restart or idle development reload requires a fresh document, the outgoing page SHALL stay live while the browser loads the replacement out of sight, then switch to it once drawn, with no held frame or loading state. Where the browser cannot load it out of sight, the outgoing view SHALL stay with Reloading status until the replacement is ready, accepting no input. If the transition is skipped or the wait ends, the page SHALL show loading feedback without a modal.

#### Scenario: The updated page loads out of sight
- **WHEN** the panel replaces an initialized Apps, Plugins or Settings page on a browser that can load pages out of sight
- **THEN** the outgoing page keeps answering scrolling and the pointer, and its Reloading status keeps moving, while the new page loads
- **AND** the new page appears with its startup reads finished and the saved view, on the same route, without adding history

#### Scenario: A press delays the switch
- **WHEN** the new page is ready while the person holds a pointer down or has just pressed a key
- **THEN** the switch waits until the press is over

#### Scenario: A write reloads the hidden page
- **WHEN** the outgoing page sends a change while the new page loads out of sight
- **THEN** the new page loads again after the change is answered, and the page shown includes the change

#### Scenario: Changed browser files require a new document
- **WHEN** the panel replaces an initialized document that cannot load out of sight and the new document still needs its startup data
- **THEN** the outgoing view and Reloading status remain visible on a supported browser until the new view is revealed
- **AND** the replacement restores the saved view and takes over on the same route without adding history

#### Scenario: The browser cannot hold the old frame
- **WHEN** the browser skips the frame transition or the new view is not ready within the bounded handoff wait
- **THEN** the replacement shows visible loading feedback instead of a blank workspace while its data settles
