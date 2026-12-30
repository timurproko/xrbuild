# windows-package-storage Specification

## Purpose

Defines per-app Windows package storage so domains group applications without redirecting earlier packages or their data.

## Requirements

### Requirement: Domain assignment is stored per app

The panel SHALL offer an optional Domain in the Main tab of the Desktop Runtime block, shown on Run for Desktop and on Build for Station or Desktop, and SHALL save it as a Desktop Run value so Run presets keep it. Headset and Browser SHALL have no Main tab. The panel SHALL show the corresponding Windows storage path alone as the field's hint. Domain is one folder label, not a DNS name.

#### Scenario: Assigned domain survives reopening
- **WHEN** a person saves a valid domain for an app and reopens it
- **THEN** the panel shows that domain and the path for that app's stable package ID

#### Scenario: No domain
- **WHEN** an app has no domain
- **THEN** the hint shows its package under Local AppData's Apps folder

#### Scenario: A preset keeps the domain
- **WHEN** a person saves a Desktop Run preset while Main shows a domain and later chooses that preset
- **THEN** Main shows that domain and the next Station or Desktop package uses it

#### Scenario: A preset without a domain
- **WHEN** a preset has no domain and the app's own settings hold one
- **THEN** the app's own domain stays in use, and an explicit empty domain means no domain

#### Scenario: Headset and Browser
- **WHEN** a person opens Run for Headset or Browser
- **THEN** there is no Main tab and no Domain

### Requirement: New packages freeze their storage identity

New Windows Desktop and station packages SHALL freeze a versioned storage contract containing the stable package ID and explicit domain assignment. Assigned packages SHALL use the Windows LocalAppDataLow known folder; unassigned packages SHALL use the LocalAppData known folder and Apps child.

#### Scenario: Two assigned apps
- **WHEN** two packages have different IDs and the same domain
- **THEN** each uses its own ID directory under that domain

#### Scenario: Assignment changes after Build
- **WHEN** the person changes an app's domain after building a package
- **THEN** that package keeps its frozen storage identity

### Requirement: New storage roots start clean

A new storage contract SHALL NOT read, copy, move or delete data from another root or reuse another root's cache. An unassigned package MAY reuse its selected existing root when it contains host cache or logs. Existing package contracts SHALL retain their prior behavior.

#### Scenario: Old data exists
- **WHEN** a new package selects a different root from an older package
- **THEN** the new package starts with its own settings and cache and leaves the old root unchanged

### Requirement: Standalone host has a reserved identity

A bare standalone host without a package or panel data override SHALL use LocalAppData Apps Host. An unassigned package SHALL NOT use Host as its ID, ignoring case. Panel data and log overrides SHALL retain precedence.

#### Scenario: Reserved package ID
- **WHEN** an unassigned package ID is Host in any capitalization
- **THEN** Build and native startup refuse the collision

### Requirement: Storage destinations are safe and owned

Build and startup SHALL reject unsafe or invalid path segments. Startup SHALL refuse a foreign, inaccessible or unsafe destination instead of redirecting to a different root.

#### Scenario: Unsupported package title or ID
- **WHEN** a Desktop or station package title or ID contains a Cyrillic letter or exceeds 64 UTF-8 bytes
- **THEN** Build refuses it with an error naming the package title

#### Scenario: Invalid domain
- **WHEN** a package declares a domain containing a Cyrillic letter, path separator or reserved Windows name
- **THEN** the package is rejected without using a fallback directory

#### Scenario: Same-root upgrade
- **WHEN** an unassigned package's existing destination has host cache or logs but no ownership marker
- **THEN** the package claims and uses that root without deleting its contents, except that Host is not adopted this way

#### Scenario: Unity same-root upgrade
- **WHEN** an assigned package's existing destination contains Unity's `Player.log` but no ownership marker
- **THEN** the package claims the root and adds its files without deleting Unity's files

#### Scenario: Interrupted first start
- **WHEN** the destination is empty, or has an empty or truncated marker for that identity in an otherwise claimable destination
- **THEN** startup claims the destination and completes the marker without removing its existing data

#### Scenario: Foreign destination
- **WHEN** the destination has a mismatched marker, unrelated unmarked data, or cannot be accessed safely
- **THEN** startup refuses it without modifying that destination
