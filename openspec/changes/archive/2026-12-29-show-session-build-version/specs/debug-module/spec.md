## ADDED Requirements

### Requirement: The Session card identifies the running build

The Session card SHALL show **Build version** below Uptime as a normal read-only item. The host SHALL report the running app's validated launch version on `core.session`: the package's frozen version for a hosted package or the selected Build platform version for a managed Run. An absent version SHALL show `--`, and the existing Session item visibility choice SHALL apply to this row.

#### Scenario: An installed package runs
- **GIVEN** a hosted package was built as 0.1.7
- **WHEN** its Debug overlay shows Session
- **THEN** Build version reads 0.1.7 even if the package opens a page published with a different version

#### Scenario: An app runs from the panel
- **GIVEN** the selected Build platform supplies version 0.1.6 for this run
- **WHEN** the overlay shows Session
- **THEN** Build version reads 0.1.6

#### Scenario: No launch version
- **WHEN** Session receives no version from a host that declares the item
- **THEN** Build version reads `--`

#### Scenario: Preset hides the version
- **WHEN** a preset hides the Build version item on Session
- **THEN** the overlay omits only that row from that card
