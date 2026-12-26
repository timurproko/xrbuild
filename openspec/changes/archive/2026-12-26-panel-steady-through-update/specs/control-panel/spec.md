## MODIFIED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without a page reload, unless page files changed with it, a page swap waits or an Update runs: it then comes with the page swap. Changed page files SHALL swap the page once idle, preserving its view, without restarting the server. A failed stylesheet swap SHALL keep the Restart fallback. An ordinary launch SHALL NOT watch files.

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

#### Scenario: Stylesheet saved with scripts while a dialog is open
- **GIVEN** a dialog is open in the development panel
- **WHEN** a pull changes a stylesheet and a script in the same save, or a stylesheet alone while that page swap waits
- **THEN** the page keeps the stylesheets it was drawn with until the dialog closes, and the swapped page loads the newest of both

#### Scenario: Stylesheet saved while an Update runs
- **GIVEN** an Update runs
- **WHEN** a panel stylesheet changes on disk
- **THEN** the page keeps the stylesheets it was drawn with and takes the new one with the page swap after the Update ends

### Requirement: App browser builds count as current by their inputs

An app's browser build SHALL count as current by a content fingerprint of its build inputs recorded in its build receipt, not by the saved time of its manifest. The inputs SHALL be the app's files except the build output, node_modules, core copy backups and git-ignored state; the manifest without launch-only fields; and the workspace package files. Run, preview, Build, Publish, export and Rebuild SHALL use this one check.

#### Scenario: Launch-only setting saved
- **WHEN** a person changes a Run setting, switches the Platform tab or builds a package, and nothing else changed since the last build
- **THEN** the app's build stays current and Rebuild is not offered for it

#### Scenario: Same bytes rewritten
- **WHEN** app.json is rewritten with the same content, as a git checkout or stash does
- **THEN** the app's build stays current

#### Scenario: Source edited
- **WHEN** an app file that is not git-ignored changes after the build
- **THEN** the build is out of date, and the Rebuild reason names the file

#### Scenario: Bundled setting changed
- **WHEN** componentLibraries, componentSettings or any manifest field not known to be launch-only changes
- **THEN** the build is out of date, and the Rebuild reason names the setting

#### Scenario: Package files changed
- **WHEN** the app's package.json or the workspace's package.json or pnpm-workspace.yaml changes
- **THEN** the build is out of date

#### Scenario: Receipt from before fingerprints
- **WHEN** a receipt records no fingerprint and its entry and output digest still match
- **THEN** the build counts as current and the receipt is rewritten with the fingerprint, so no app rebuilds only because of the upgrade

#### Scenario: Files cannot be opened for now
- **WHEN** the panel cannot open an app's files for the moment, because it is short of file handles or another program holds them
- **THEN** the build check fails and is made again later, and the app is not reported out of date for those files

## ADDED Requirements

### Requirement: Served files close when the page leaves

The panel SHALL close a file it serves when the page that asked for it goes away before the file is sent, so a page replaced or closed while it loads does not keep one of the panel's file handles open.

#### Scenario: Page leaves while a file is sent
- **WHEN** a page goes away while the panel is still sending it a large file
- **THEN** the panel closes that file without reading the rest of it
