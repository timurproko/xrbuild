## MODIFIED Requirements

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
