# app-settings Specification

## Purpose

Lets an app expose its own parameters in the panel and consume their values consistently in standalone, managed and delivered runs.

## Requirements

### Requirement: Apps declare typed settings without running code

An app SHALL be able to declare an ordered list of settings in its manifest. Each setting SHALL have a unique stable ID, display label, type and valid default. Supported types SHALL be an enum with labelled choices, a boolean toggle and a finite number with minimum, maximum and step. Discovery SHALL validate declarations without executing app code.

#### Scenario: Settings for different purposes

- **WHEN** an app declares a palette choice, a sound toggle and a volume range
- **THEN** discovery exposes their labels, types, defaults and valid values in declaration order

#### Scenario: Invalid manifest data

- **WHEN** a manifest contains duplicate IDs, invalid defaults, malformed constraints or saved values outside its declaration
- **THEN** the panel reports the offending fields through manifest validation and does not expose unchecked controls or values

### Requirement: One conditional App settings section

The selected app's Settings card SHALL show exactly one **App** tab in compact view and the same section in expanded view only when the app has a valid non-empty declaration. It SHALL generate standard controls in declaration order, independent of Render, component-library settings and platform, and retain the existing lock for read-only apps.

#### Scenario: Switch between apps

- **WHEN** the person switches from one app that declares settings to another that declares different settings
- **THEN** the App tab shows only the newly selected app's controls and values
- **AND** switching to an app with no declaration or an empty declaration removes App and leaves a visible section selected

#### Scenario: A component library named App

- **WHEN** an app declares its own settings and consumes a component library with the display name App
- **THEN** compact Settings shows distinct labels and can select, restore and reorder each section independently

#### Scenario: Headset app

- **WHEN** the selected headset app declares settings
- **THEN** the App section is available on its Settings card even though Render is not

#### Scenario: Read-only bundled app

- **WHEN** a read-only bundled app declares settings
- **THEN** the values are visible but locked, and saved and live writes are refused

### Requirement: Idle edits save only to the selected app

When the app is idle, a valid edit SHALL be saved to that app's stored values through the normal manifest validation and conflict checks. An unset value SHALL use the declared default. Edits SHALL preserve unrelated fields and SHALL NOT modify the declaration or another app.

#### Scenario: Reopen after saving

- **WHEN** the person changes an enum choice while the app is idle and reopens the panel
- **THEN** the saved choice is shown and used on the next launch, and unedited controls use their saved values or defaults

#### Scenario: Invalid or conflicting write

- **WHEN** a write supplies an undeclared setting, a wrongly typed or off-step value, or conflicts with a newer change to the manifest
- **THEN** it is refused with guidance and does not overwrite stored settings

### Requirement: Live edits affect one authorized managed run

An active managed run SHALL start with the saved effective values. An edit SHALL update only the named run's temporary values and reach its app without a restart; it SHALL NOT save to the manifest. The panel and runtime SHALL reuse the existing managed run identity and live-settings transport. Stop SHALL discard the temporary values.

#### Scenario: Edit two parameters during a run

- **WHEN** the person changes two different App settings and reloads the panel during the run
- **THEN** each value reaches the running app and both remain visible after reload without affecting Render or disk
- **AND** after Stop the panel and next run use the saved values again

#### Scenario: Retired or unrelated run

- **WHEN** an edit for an ended run arrives, or a page polls with missing, retired or unrelated run credentials
- **THEN** the request is refused without saving or exposing app settings to the wrong run

### Requirement: Runtime reads effective values and notifies on change

An opted-in app SHALL be able to synchronously read a setting by ID and subscribe to changes. Initial resolution SHALL use valid launch values, then valid deployed values, then declaration defaults. The runtime SHALL notify only for changed values, preserve the last valid values on an invalid poll, and release live subscriptions at teardown.

#### Scenario: App runs standalone

- **WHEN** an app initializes without managed launch values or a deployment stamp
- **THEN** the declared defaults are immediately readable without contacting a panel

#### Scenario: Temporary live changes

- **WHEN** an authorized run receives a different valid snapshot followed by the same snapshot again
- **THEN** subscribed app code observes the change once and an unsubscribed or disposed listener receives nothing further

#### Scenario: App with no settings

- **WHEN** an app does not declare or opt into app settings
- **THEN** it needs no source changes and the feature adds no polling or deploy metadata

### Requirement: Delivery freezes saved App values in its page

Build with embedded content and Publish SHALL stamp the saved effective values into their delivered page, not into source or shared build output. A package that opens a published page, including Headset, SHALL use that release's stamp. The panel SHALL explain that changing App settings for published content requires re-publishing rather than just rebuilding the launcher.

#### Scenario: Embedded package on another machine

- **WHEN** an embedded package is built from saved settings and later run with no panel
- **THEN** the app reads the values frozen at build time without polling

#### Scenario: Change settings after publishing

- **WHEN** the person changes a saved setting after publishing and opens the same published page or rebuilds a published-only launcher
- **THEN** the old release keeps its values until the app is re-published
- **AND** a launcher at the same address sees the new values on its next page load after re-publication
