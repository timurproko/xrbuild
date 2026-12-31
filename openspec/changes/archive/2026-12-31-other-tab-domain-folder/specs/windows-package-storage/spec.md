## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Open folder opens the Domain's data folder

The Domain input SHALL hold a folder button with the tooltip Open folder whenever its hint names a folder. Pressing it SHALL open that folder in Explorer, resolving the Windows known folder as the package's own launch does. When the folder does not exist yet, it SHALL open the nearest existing folder above it and say so. It SHALL NOT create any folder.

#### Scenario: The package has started before
- **WHEN** the person presses Open folder and the hint's folder exists
- **THEN** Explorer shows that folder

#### Scenario: The package has not started yet
- **WHEN** the person presses Open folder before the package has made its folder
- **THEN** Explorer shows the nearest existing folder above it, a notice names both folders, and no folder is created
