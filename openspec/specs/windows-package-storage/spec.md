# windows-package-storage Specification

## Purpose

Defines per-app Windows package storage so domains group applications without redirecting earlier packages or their data.

## Requirements

### Requirement: Domain assignment is stored per app

The panel SHALL offer an optional Domain in the Other tab of the Desktop Runtime block, shown on Run for Desktop and on Build for Station or Desktop, and SHALL save it as a Desktop Run value so Run presets keep it. Headset and Browser SHALL have no Other tab. The panel SHALL show the corresponding Windows storage path alone as the field's hint. Domain is one folder label, not a DNS name.

#### Scenario: Assigned domain survives reopening
- **WHEN** a person saves a valid domain for an app and reopens it
- **THEN** the panel shows that domain and the path for that app's stable package ID

#### Scenario: No domain
- **WHEN** an app has no domain
- **THEN** the hint shows its package under Local AppData's Apps folder

#### Scenario: A preset keeps the domain
- **WHEN** a person saves a Desktop Run preset while Other shows a domain and later chooses that preset
- **THEN** Other shows that domain and the next Station or Desktop package uses it

#### Scenario: A preset without a domain
- **WHEN** a preset has no domain and the app's own settings hold one
- **THEN** the app's own domain stays in use, and an explicit empty domain means no domain

#### Scenario: Headset and Browser
- **WHEN** a person opens Run for Headset or Browser
- **THEN** there is no Other tab and no Domain

#### Scenario: Settings saved under Main
- **WHEN** an app's tab order, Run values or Run presets were saved while the tab was named Main
- **THEN** Other shows the same Domain in the same place without a migration

### Requirement: New packages freeze their storage identity

New Windows Desktop and station packages SHALL freeze a versioned storage contract containing the stable package ID and explicit domain assignment. Assigned packages SHALL use the Windows LocalAppDataLow known folder; unassigned packages SHALL use the LocalAppData known folder and Apps child.

#### Scenario: Two assigned apps
- **WHEN** two packages have different IDs and the same domain
- **THEN** each uses its own ID directory under that domain

#### Scenario: Assignment changes after Build
- **WHEN** the person changes an app's domain after building a package
- **THEN** that package keeps its frozen storage identity

### Requirement: New storage roots start clean

A new storage contract SHALL NOT read, copy, move or delete data from another root or reuse another root's cache. An unowned selected package root SHALL start fresh after backing up its existing contents in place. Existing `dataFolder` contracts SHALL retain their prior behavior.

#### Scenario: Old data exists
- **WHEN** a new package selects a different root from an older package
- **THEN** the new package starts with its own settings and cache and leaves the old root unchanged

### Requirement: Standalone host has a reserved identity

A bare standalone host without a package or panel data override SHALL use LocalAppData Apps Host. An unassigned package SHALL NOT use Host as its ID, ignoring case. Panel data and log overrides SHALL retain precedence.

#### Scenario: Reserved package ID
- **WHEN** an unassigned package ID is Host in any capitalization
- **THEN** Build and native startup refuse the collision

### Requirement: Storage destinations are safe and owned

Build and startup SHALL reject unsafe or invalid path segments. Startup SHALL refuse a foreign, inaccessible or unsafe destination instead of redirecting to a different root. A complete matching owner marker SHALL retain the package's existing data without starting a new backup.

#### Scenario: Unsupported package title or ID
- **WHEN** a Desktop or station package title or ID contains a Cyrillic letter or exceeds 64 UTF-8 bytes
- **THEN** Build refuses it with an error naming the package title

#### Scenario: Invalid domain
- **WHEN** a package declares a domain containing a Cyrillic letter, path separator or reserved Windows name
- **THEN** the package is rejected without using a fallback directory

#### Scenario: Same-root upgrade
- **WHEN** a new package selects an unmarked folder containing an earlier app build's cache or logs
- **THEN** startup moves the existing entries into one `backup-<yyyyMMdd-HHmmss>` folder inside the selected root before starting with fresh data

#### Scenario: Unity same-root upgrade
- **WHEN** a new package selects an unmarked folder containing Unity's `Player.log` and other files
- **THEN** startup moves all existing top-level entries into the dated backup without changing their contents and starts with fresh data

#### Scenario: Interrupted first start
- **WHEN** a package has an empty root or finds an incomplete owner marker for its own identity without an active backup note
- **THEN** startup claims the empty root or backs up the existing entries before claiming the nonempty root

#### Scenario: Foreign destination
- **WHEN** the destination has a mismatched owner marker or cannot be accessed safely
- **THEN** startup refuses it without modifying its existing entries

### Requirement: A same-root backup is recoverable

The host SHALL flush a note identifying the dated destination and original top-level entries before moving any of them. Moves SHALL NOT replace or copy entries, and the host SHALL NOT create new app data until the backup and owner marker are complete.

#### Scenario: Locked file blocks a move
- **WHEN** an entry cannot be moved after earlier entries were moved
- **THEN** startup moves back the entries already moved and shows the App storage error
- **AND** if rollback is blocked, it leaves the note and remaining entries available for recovery

#### Scenario: Start after interruption
- **WHEN** a package starts with a valid note for its interrupted backup
- **THEN** startup reconciles the recorded entries and finishes the move in the same dated backup folder, or completes a previously started rollback before a new attempt

#### Scenario: Unsafe or ambiguous recovery state
- **WHEN** a backup involves a reparse point, an unreadable note, a missing recorded backup folder or an ambiguous recorded entry
- **THEN** startup shows the App storage error without following a reparse point, overwriting an entry or starting the app

### Requirement: Open folder opens the Domain's data folder

The Domain input SHALL hold a folder button whenever its hint names a folder. With a Domain set it SHALL open the Domain's own folder, whether or not the app's folder inside it exists; without one it SHALL open the app's folder under Local AppData's Apps, resolving the known folders as the package's own launch does. It SHALL NOT create a folder, open a folder above it or show a notice, and SHALL be disabled while the folder is missing.

#### Scenario: The package has started before
- **WHEN** the person presses Open folder and its folder exists
- **THEN** Explorer shows that folder, with no notice

#### Scenario: Another app made the Domain folder
- **WHEN** a Domain is set and its folder exists without this app's folder inside it
- **THEN** the button is enabled and opens the Domain's folder

#### Scenario: The package has not started yet
- **WHEN** the button's folder does not exist yet
- **THEN** the button stays focusable but disabled, its tooltip and its description for screen readers read Folder not created yet, and a press opens nothing and shows no notice

#### Scenario: The folder appears while shown
- **WHEN** the built app's first start or another app makes the folder while the Other tab shows, or the Domain changes to one whose folder exists
- **THEN** the button enables within a few seconds, without a reload

#### Scenario: The folder goes before the press
- **WHEN** the folder disappears after the last check and the person presses the button
- **THEN** nothing opens, no notice shows and the button becomes disabled
