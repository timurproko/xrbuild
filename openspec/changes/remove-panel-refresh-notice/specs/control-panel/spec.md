## MODIFIED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without reloading the page once its replacement loads. Changes a swap cannot cover SHALL mark the existing status-bar Restart without a toast, automatic page reload or server restart. A fresh document SHALL clear this browser-asset flag. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had and the existing status-bar Restart becomes needed

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the existing status-bar Restart becomes needed without a toast or automatic page reload

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the existing status-bar Restart becomes needed without a toast or automatic page reload, retaining its normal work blockers

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** the existing status-bar Restart becomes needed without a toast or automatic page reload and the input or dialog remains intact

#### Scenario: Change detection stays shared
- **WHEN** a panel browser asset changes in developer mode
- **THEN** existing stream listeners still receive the asset-change signal, which the reload client uses for stylesheet replacement or the existing Restart indicator

#### Scenario: Stylesheet not loaded on this page
- **WHEN** a changed stylesheet has no matching loaded link or import
- **THEN** the existing status-bar Restart becomes needed rather than silently dropping the change

#### Scenario: Pending files survive status refreshes
- **WHEN** server freshness polling or an Apps state push reports no server restart needed after an unswapped browser asset changes
- **THEN** the current document's browser-asset Restart flag remains set

#### Scenario: Explicit Restart loads fresh assets
- **WHEN** the person clicks the existing Restart item after browser assets change
- **THEN** its existing action restarts the server and replaces the browser document, loading fresh assets and clearing that document's browser-asset Restart flag

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified

### Requirement: Maintenance status bar

Every panel page SHALL show Restart, Rebuild and Update at bottom-left with their colours and hover reasons. Pending unswapped browser assets SHALL show Restart first; otherwise priority SHALL be Update, Rebuild, then Restart, with the next lower action beside a failed Update. Blocked actions SHALL be disabled with a reason. Update SHALL rebuild and restart as needed; Rebuild SHALL restart when needed. These controls SHALL NOT appear in the menu or header.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the left side of the bar is empty, keeping its height and the console items on the right

#### Scenario: Update available
- **WHEN** new commits are available while a rebuild or restart is also needed and no browser assets are pending
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the most recent Update failed and is still available while a rebuild or restart is needed and no browser assets are pending
- **THEN** Rebuild shows beside Update, or Restart when no rebuild is needed, until an Update is retried or succeeds

#### Scenario: Rebuild needed
- **WHEN** host sources changed, no update is available and no browser assets are pending
- **THEN** Rebuild shows in its colour with Host sources changed on hover, Restart is hidden, and clicking Rebuild runs it

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** only Restart shows in its colour, and clicking it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap even if Update or Rebuild is needed
- **THEN** the existing Restart item shows first with Panel files changed on hover until a fresh document loads, after which normal maintenance priority resumes

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed
- **THEN** Restart shows disabled with "Desktop setup in progress" on hover, and comes back when the setup ends

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring
