## ADDED Requirements

### Requirement: A stray error does not end the panel

When panel or plugin code throws an error that nothing catches, or rejects a promise that nothing handles, the panel worker or front SHALL write the error with its stack to the panel log and keep serving. Open pages SHALL keep their session and running jobs SHALL continue. When the worker still exits, the panel log SHALL hold its error output and exit code or signal, and the front SHALL keep its port and start a fresh worker. Quit SHALL end the panel even when a service fails to close.

#### Scenario: Plugin code throws during a package build

- **WHEN** a packager's build throws from a timer callback and leaves a rejected promise unhandled, then finishes
- **THEN** the build ends done, the panel answers from the same instance that started it, and the panel log holds both errors with their stacks

#### Scenario: A stray error inside a package target

- **WHEN** the stray error is raised from a callback the package target started
- **THEN** the log line is written outside the target's file boundary and does not fail the build

#### Scenario: The worker exits

- **WHEN** the panel worker prints to its error output and exits with code 3 during a build while a page is open
- **THEN** the panel log holds the printed line and the front reports `The panel worker exited unexpectedly (3)`
- **AND** requests sent while a fresh worker starts on the same port wait for it and are answered, while the build that worker ran is lost

#### Scenario: A fresh worker fails again

- **WHEN** a worker the front started this way exits within a minute of taking over
- **THEN** the front reports the exit and closes the panel instead of starting another worker

#### Scenario: Quit while a service cannot close

- **WHEN** Quit is confirmed and a plugin service throws while closing
- **THEN** the worker exits and the panel closes

## MODIFIED Requirements

### Requirement: Warm panel handoff

When the front's loaded files are unchanged, the panel SHALL keep its public loopback port available during a restart and prepare a replacement without opening exclusive services. It SHALL transfer service ownership only after unconfirmed work has finished and the old worker has released its services. A failed preparation SHALL leave the old worker serving and expose the failure. If the front's loaded files changed, Restart SHALL perform a full restart so the front loads them too.

#### Scenario: Idle restart switches workers
- **WHEN** a replacement prepares successfully and the old worker becomes idle
- **THEN** the front drains admitted requests, the old worker releases services and exits, and the replacement activates from its prepared discovery before held requests resume
- **AND** the existing event stream ends and the page reconnects to the replacement

#### Scenario: Exclusive service cannot close
- **WHEN** an old service reports that it could not close
- **THEN** the prepared replacement does not activate or create a competing service
- **AND** the front keeps its public port and holds requests, and once the old worker has exited it starts a fresh worker that discovers and opens every service itself

#### Scenario: Replacement preparation fails
- **WHEN** replacement discovery fails before ownership transfers
- **THEN** the old worker remains available and the page shows a readable restart failure notice

#### Scenario: Busy app and maintenance work
- **WHEN** Restart is confirmed while an app or other work is active
- **THEN** the panel stops confirmed runtime-file work at its safe write boundary and waits for cleanup before preparing
- **AND** saves already committed remain intact, while confirmed apps and live hand sessions stop at the switch
- **AND** an in-place install or plugin setup without a safe commit boundary continues while the old panel serves, and preparation starts automatically after it finishes successfully

#### Scenario: The old worker still serves during preparation
- **WHEN** a warm restart is pending and the old worker has not locked the transfer
- **THEN** the page keeps its sending controls and treats a preparing old worker's response as restart progress
- **AND** Update, Rebuild and changes to replacement inputs are refused; project settings read on demand can still be saved
- **AND** newly admitted work holds transfer until it ends or a later Restart confirms it from the same page
- **AND** the reload label appears only when the panel begins transferring or the page detects the replacement

#### Scenario: Front code changed
- **WHEN** a loaded front file has changed since the front started
- **THEN** Restart closes the old front and starts a fresh process, using the snapshot wrapper or silent shortcut relaunch
- **AND** an unchanged front retains the warm handoff

#### Scenario: Public loopback authorization
- **WHEN** the front forwards HTTP or a WebSocket upgrade to a worker
- **THEN** the worker checks the public Host and Origin rather than the private listener's port
