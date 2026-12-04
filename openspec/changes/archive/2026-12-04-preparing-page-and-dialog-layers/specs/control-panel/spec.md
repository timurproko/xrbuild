## ADDED Requirements

### Requirement: Development launch shows preparation in the browser

While the explicit development command prepares its snapshot, the panel address SHALL answer on loopback with a Preparing page in the panel's Loading style that names the current step and the number of files copied. The page SHALL move into the panel when it is ready, keeping the requested path, and SHALL show the reason when preparation fails. It SHALL offer no actions and expose nothing but that progress.

#### Scenario: Panel address opened during preparation
- **WHEN** the panel address is opened while the snapshot is being copied
- **THEN** the page shows Preparing with the current step and a file count that grows

#### Scenario: Preparation finishes
- **WHEN** the snapshot is ready and the panel starts on the same address
- **THEN** the open page loads the panel at the path it was opened with, without a manual reload

#### Scenario: Preparation fails
- **WHEN** preparation stops with an error while the page is open
- **THEN** the page shows that error in place of the progress and stops waiting
