## MODIFIED Requirements

### Requirement: The host publishes machine load

The host SHALL publish a machine topic once a second while it is watched, with CPU load, GPU load, memory in use and video memory in use, and their totals, and the used and total space of each volume a fixed drive letter of its own reaches, once per volume. It SHALL NOT sample while unwatched. A value that cannot be measured SHALL be omitted without affecting the others.

#### Scenario: Machine card while an app runs
- **WHEN** the machine card is on a board and an app runs
- **THEN** it shows CPU, GPU, memory and video memory with totals, updated every second

#### Scenario: Not watched
- **WHEN** no client watches the machine topic
- **THEN** the host reads no system counters for it

#### Scenario: A counter is unavailable
- **WHEN** the GPU load counter cannot be read on a machine
- **THEN** the card shows GPU as unavailable, the other three meters keep updating, and the failure is logged once

#### Scenario: Packaged app
- **WHEN** a packaged app runs without the panel and its overlay shows the machine card
- **THEN** the card shows live values

#### Scenario: Local drives
- **WHEN** the machine card is shown while an app runs on a PC with fixed drives C: and D:
- **THEN** under VRAM it shows a C: and a D: meter in letter order, each with its used and total space such as 323.7 GB / 952.4 GB, in neutral grey and without a history trace

#### Scenario: Drives that are not local disks
- **WHEN** a drive letter is a removable, optical or network drive
- **THEN** the card has no row for it

#### Scenario: Each volume once
- **WHEN** P: is a subst alias of D:, or another letter names the same volume as D:
- **THEN** the card lists D: once and has no row for the alias letter

#### Scenario: A drive cannot be read
- **WHEN** a fixed drive cannot be read, such as a locked encrypted drive
- **THEN** the card has no row for it and the other drives keep updating

#### Scenario: The app stops
- **WHEN** the app stops while the card shows drives
- **THEN** the drive rows stay in place with -- until the next sample
