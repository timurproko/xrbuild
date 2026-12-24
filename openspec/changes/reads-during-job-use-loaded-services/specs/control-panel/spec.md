## ADDED Requirements

### Requirement: Page reads during a job answer from loaded plugin services

While a job runs, a page read gated on plugin discovery, including the panel extension list, an extension's own reads and its browser files, SHALL answer from the loaded plugin services and extensions without waiting for a running discovery check or re-reading extension declarations. With no job running, such reads SHALL wait for the check as before, and actions needing fresh services SHALL keep their gate.

#### Scenario: A slow check runs during a build
- **GIVEN** a job is running and a plugin discovery check is still in flight
- **WHEN** the page reads the extension list, an extension's state, an extension's browser file or another gated read
- **THEN** each read answers from the loaded services before the check settles
- **AND** the page's own session check reaches the panel and the page does not show Session closed

#### Scenario: Reads with no job running
- **WHEN** no job runs and a plugin discovery check is in flight
- **THEN** an extension read waits for that check and then answers

#### Scenario: An action during a job
- **WHEN** a job runs and an action that needs fresh plugin services is sent while a check is in flight
- **THEN** the action still waits for the check and refuses with retry guidance at the deadline
