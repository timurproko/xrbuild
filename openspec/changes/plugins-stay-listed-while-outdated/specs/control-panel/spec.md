## ADDED Requirements

### Requirement: Plugins stay listed while components are out of date

While application components are out of date, being rebuilt, or failed or cancelled, the panel SHALL keep listing and using the last good built copy for the plugin list, names, platforms, settings and status. A new copy SHALL replace it in one step, only when complete, with no moment in which the list is empty. After a restart the panel SHALL use the last valid built copy on disk, and with none SHALL need a rebuild and start it at once. Out of date alone SHALL NOT make a plugin unavailable or hidden; only invalid, conflicting, crashed or missing files SHALL, and one such plugin SHALL NOT remove the others. A copy whose files differ from what its build recorded SHALL NOT be used.

#### Scenario: Sources change
- **WHEN** a source file of an embedded plugin package changes
- **THEN** the Headset, WebXR and Station plugins stay listed with their platforms and without a problem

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
