# Spec Delta

## ADDED Requirements

### Requirement: The host publishes machine load

The host SHALL publish a machine topic once a second while it is watched, with CPU load, GPU load, memory in use and video memory in use, and their totals. It SHALL NOT sample while unwatched. A value that cannot be measured SHALL be omitted without affecting the others.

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

### Requirement: The host publishes a system record

The host SHALL publish once per run a record with the screen, window, GPU, CPU and core count, memory, operating system, and the active display and input providers, and SHALL replay it to clients that connect later.

#### Scenario: System card
- **WHEN** the Debug page opens after the app started
- **THEN** the system card shows the machine description and the app's display and input providers

#### Scenario: View changes
- **WHEN** a 3D display switches between 2D and 3D
- **THEN** the system card shows the current view

### Requirement: The SDK publishes renderer counters

The SDK SHALL publish, while watched, the renderer's draw calls and triangles per frame summed over every eye pass, and its geometry, texture and shader program counts and eye size. It SHALL NOT change the app's renderer settings.

#### Scenario: Stereo frame
- **WHEN** an app draws 100 calls per eye in 3D
- **THEN** the renderer card shows 200 draw calls

#### Scenario: App manages counter reset itself
- **WHEN** an app has disabled the renderer's automatic counter reset
- **THEN** the card still shows per-frame calls and triangles and the app's own counters are unchanged

### Requirement: Built-in presets include the performance cards

The built-in Performance and Everything presets SHALL include the machine, renderer and system cards. Presets a person has edited SHALL NOT change.

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults after this change
- **THEN** Performance lists frame, session, machine, renderer and system

#### Scenario: Edited preset
- **WHEN** a person edited Performance before this change
- **THEN** its cards stay as edited and the new cards are offered in the library
