## ADDED Requirements

### Requirement: A Desktop run is running only once its host reports

On Desktop, a run SHALL read Launching until the host's first status line and Running from it. Until then the launch SHALL end at the first of that line, the host's exit, Stop or a limit of 60 s.

#### Scenario: A host that never reports
- **WHEN** the host prints no status line within the limit
- **THEN** the host is closed gently, forced after 20 s, and the launch says it reported no status

#### Scenario: A main page that cannot load
- **WHEN** the host reports that its main page could not load, before or within 15 s after its first status line
- **THEN** the launch ends with that reason and the host is closed

### Requirement: A host that ends before it reports fails the launch with its own reason

A host that ends before its first status line SHALL fail the launch at once with its own error line or, without one, its exit code in plain words: another host is running (code 3, whenever it exits), the app's storage cannot be used (code 4), a crash code, or a program that could not start.

#### Scenario: A host that exits at once
- **WHEN** the host process ends before its first status line
- **THEN** Play fails with the host's reason, the run bar returns to Play with that message and no host is left

#### Scenario: Another host blocks the launch
- **WHEN** the host ends with code 3
- **THEN** the message names each other host and its Stop button asks it to close first and ends it by force after 20 s

### Requirement: A held host window is shown although the panel started the host hidden

The host SHALL show its window when it is told to, also when the panel started it with a hidden window and the window was held until its monitor was checked.

#### Scenario: A windowed app on a chosen monitor
- **WHEN** a windowed app runs on a chosen monitor and the host has proved its monitor
- **THEN** the app's window is visible on that monitor
