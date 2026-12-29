## ADDED Requirements

### Requirement: Plugins stay listed while components are out of date

While application components are out of date, being rebuilt, failed or cancelled, the panel SHALL keep listing and using the last good verified built copy, and SHALL NOT hide a plugin for being out of date alone.

#### Scenario: One step, one fault
- **WHEN** a new copy completes, or one plugin has invalid or missing files
- **THEN** the new copy replaces the old in one step with no empty list, and the other plugins stay listed

#### Scenario: Copy changed on disk
- **WHEN** a copy's files differ from what its build recorded
- **THEN** that copy is not used

#### Scenario: Restart with no valid copy
- **WHEN** the panel starts and no valid copy exists
- **THEN** no copy is listed, the Rebuild hint stays, and a foreign, malformed or damaged record is preserved for Rebuild instead of being run or replaced

#### Scenario: Sources change
- **WHEN** a source file of an embedded plugin package changes
- **THEN** the Headset, WebXR and Station plugins stay listed with the last verified list, names, platforms, settings and status, the Rebuild hint stays, and no problem is shown

#### Scenario: Rebuild fails or is cancelled
- **WHEN** a component rebuild fails or is cancelled
- **THEN** the plugins keep running from the last complete copy, and a later failure still names that copy

#### Scenario: New copy completes
- **WHEN** a rebuild completes while the plugin list is read
- **THEN** every read lists the previous copy's plugins until the new ones have loaded, then the new ones

#### Scenario: Restart after a failed rebuild
- **WHEN** the panel starts and the last rebuild failed but a valid copy exists
- **THEN** the plugins load from that copy; with no valid copy the components need a rebuild

### Requirement: Outdated components still gate Build, Publish and Run

While application components are out of date, Build, Publish and Run SHALL NOT use outdated code: Publish and the other plugin actions SHALL be refused naming Rebuild, and Build and Run SHALL wait for a rebuild or start one first.

#### Scenario: Publish while out of date
- **WHEN** the person publishes while components are out of date
- **THEN** Publish is refused with the reason to Rebuild, although the plugins stay listed

### Requirement: A newer panel restarts by itself only when its replacement is ready and nothing runs

When the panel's own code is newer than the running process, the panel SHALL restart by itself only while its components are installed and current and no work is running, checking both again when the restart is admitted.

#### Scenario: Refused restart
- **WHEN** a restart is refused
- **THEN** it does not delay the rebuild it still needs

#### Scenario: Start with no usable copy
- **WHEN** the panel starts with no usable copy and a receipt of its own
- **THEN** it waits while another producer holds the lock, checks again when that producer releases it, and starts the one rebuild by itself only when the receipt is its own and the output is not damaged

#### Scenario: Sources move on while the panel is busy
- **WHEN** a newer version is ready but a project is running, and the sources change again before the project stops
- **THEN** no restart happens for the older version and the next rebuild owes its own restart
