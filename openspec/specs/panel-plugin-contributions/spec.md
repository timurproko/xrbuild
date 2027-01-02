# panel-plugin-contributions Specification

## Purpose

Lets selected enabled plugins contribute owned panel controls and console content through versioned public contracts without depending on core implementation paths.

## Requirements

### Requirement: Selected owner extension lifecycle

The panel SHALL activate a declared panel extension only from its selected enabled owner through contained module resolution and a supported versioned factory contract. Service identity SHALL be independent of opening its UI. Discovery and activation SHALL NOT start hardware, acquisition or capture, or write default configuration merely to display the extension.

#### Scenario: Passive discovery and activation
- **WHEN** an enabled selected plugin declares a compatible extension and a panel starts
- **THEN** its service is activated once for that panel and resolved home, without automatically starting devices, recording or settings writes
- **AND** opening its drawer in another page does not create another service

#### Scenario: Ambiguous or unsupported owner
- **WHEN** ownership conflicts, the selected source is missing or disabled, containment fails or a version is unsupported
- **THEN** the affected extension is unavailable with a bounded reason and no fallback to another owner

### Requirement: Published server and browser boundary

Plugin access to panel capabilities SHALL use the published plugin API and scoped host contexts. Browser contributions SHALL have a browser-safe published contract without Node-only transitive dependencies. Core SHALL supply checked owner assets, scoped requests/events and shared UI helpers without requiring plugin imports of core implementation paths.

#### Scenario: Shared name editor and confirmation
- **WHEN** a plugin uses standard inline naming or confirmation controls
- **THEN** it receives the shared helpers through the published browser contract rather than copying them or importing private panel source

#### Scenario: Missing optional capability
- **WHEN** a loaded extension requests a capability the host does not advertise
- **THEN** the action remains unavailable with compatible guidance rather than claiming support or importing a private fallback

### Requirement: Owned run-control contribution

A compatible extension SHALL be able to contribute a control immediately after Pause on Apps, Hands and shared active-app headers. The host SHALL provide owned mount/state access and retain Run/Pause semantics. Contributions SHALL identify their bound target, preserve accessibility and not conceal a target stop or error with stale extension status.

#### Scenario: Target changes while a status is pending
- **WHEN** a target stops or is replaced before an extension status update completes
- **THEN** the update cannot attach to the replacement target or override its actual lifecycle error

#### Scenario: Button placement
- **WHEN** an enabled contribution is mounted on either eligible run header
- **THEN** it appears immediately after Pause without querying or replacing unrelated core DOM

### Requirement: Owned console contribution

A compatible extension SHALL be able to add an owner-qualified console tab in the status bar that doubles as its opener, with toolbar actions, header controls between its title and those actions, a fixed strip under the toolbar and a scrolling body in the drawer. The host SHALL retain the existing drawer's resize bounds, default height, open/close state, focus, selection and persisted ordering. Duplicate contribution identities SHALL be refused.

#### Scenario: Extension tab opened from status bar
- **WHEN** the person activates an extension's status-bar item
- **THEN** the existing console opens on that tab and a second activation closes it under the ordinary console behavior
- **AND** the drawer header shows the contributed title, not a second tab

#### Scenario: Fixed controls and scrolling rows
- **WHEN** the contributed body's content is longer than the drawer
- **THEN** only the body scrolls while its toolbar and fixed strip remain available

#### Scenario: Existing console without plugins
- **WHEN** no compatible extension is selected
- **THEN** Jobs, Logs and Debug retain their existing content, controls, focus and persisted ordering without placeholders

#### Scenario: Restoring a contributed tab
- **WHEN** a previously reordered contribution becomes available after the built-in tabs have appeared
- **THEN** its single status-bar tab returns to its saved place without duplicating any item

#### Scenario: Header controls
- **WHEN** an extension's tab puts controls in its header mount
- **THEN** they sit between the tab's title and its toolbar actions and span the width between them

### Requirement: Bounded extension retirement

Disable, owner replacement and panel shutdown SHALL retire commands, subscriptions, routes and UI within bounded cleanup. Active work SHALL respect existing busy and safe-reload rules. Closing contributed UI SHALL NOT itself stop backend work. Retired callbacks SHALL not mutate replacement services, targets or documents.

#### Scenario: Drawer closed during capture
- **WHEN** the person hides a plugin's console tab while its backend operation remains valid
- **THEN** that operation continues under server ownership and is visible when the tab reopens

#### Scenario: Extension disabled during owned work
- **WHEN** an extension is explicitly disabled or the panel shuts down while it owns work
- **THEN** new commands stop, bounded finalization runs, owned capabilities retire and no callback can revive retired work

#### Scenario: Unsafe code replacement
- **WHEN** a changed executed module cannot be safely replaced under existing service rules
- **THEN** the panel requires an actual restart rather than silently retaining old code or unloading active work unsafely

### Requirement: Contributions stay through a panel restart

When a panel restart reloads a page, the page SHALL draw each extension's last console tabs and run controls in their places, disabled, until the extension mounts again, and a console drawer open on one of those tabs SHALL stay on it, saying Refreshing, rather than fall back to Logs. Once the new panel's answer no longer names an extension, its remembered tabs and run controls SHALL go.

#### Scenario: Page reloaded by a restart
- **GIVEN** an extension shows a Recordings tab in the status bar and a Camera button in the run control
- **WHEN** a restart reloads the page and the new panel has not yet named its extensions
- **THEN** the Recordings tab and the Camera button show in the same places, disabled
- **AND** they work again once the extension has mounted

#### Scenario: Drawer open on a plugin tab
- **GIVEN** the console drawer shows the Recordings tab
- **WHEN** a restart reloads the page and the extension has not mounted yet
- **THEN** the drawer stays on Recordings, disabled and saying Refreshing, and does not show Logs

#### Scenario: Plugin removed by the update
- **WHEN** the new panel's answer no longer names an extension the page remembered
- **THEN** its remembered tab and run controls go

#### Scenario: An Update changes a server module
- **GIVEN** an extension contributes a status-bar tab and run control
- **WHEN** Update changes its executed server module and restart is pending
- **THEN** the old panel refuses the retired extension's operations while the page keeps its tab and run control disabled without saving the shortened list
- **AND** the replacement restores them when its extension mounts

#### Scenario: Restart fails
- **WHEN** the Update restart fails and the old panel no longer serves an extension
- **THEN** the page removes that retired extension's tab and controls
