## MODIFIED Requirements

### Requirement: Restart keeps the page consistent

While restarting, pages SHALL preserve loaded plugin lists on refused refreshes and suppress transient request errors. A responsive snapshot preparer SHALL keep Restart waiting with its named step beyond the missing-server allowance, and only an explicit preparation failure or absence of both preparer and replacement for that allowance SHALL show a fully readable failure.

#### Scenario: Replacement swaps in
- **WHEN** a replacement panel answers
- **THEN** the page swaps once it reports ready or after a short grace, keeps its document when its served files are unchanged, and otherwise loads the same document URL fresh
- **AND** an unchanged page resumes its controls while its data refreshes in the background

#### Scenario: Restart from the menu
- **WHEN** the person chooses Restart and background refreshes fail while the new process starts
- **THEN** the page shows only the Reloading automatically… label, then resumes or reloads, without a Something went wrong dialog

#### Scenario: First snapshot preparation is slow
- **WHEN** explicit Restart enters a responsive snapshot preparation lasting longer than thirty seconds
- **THEN** the label keeps waiting, its tooltip names the actual step, and the page swaps when the replacement panel answers

#### Scenario: Preparation fails
- **WHEN** the preparer reports a real failure
- **THEN** Restart failed shows its full reason and recovery control without clipping the message

#### Scenario: Replacement never returns
- **WHEN** neither a recognized preparer nor a replacement panel answers for the unavailable allowance
- **THEN** Restart failed shows the complete recovery sentence with bounded requests rather than waiting on an unbounded fetch

#### Scenario: Restart inside an existing snapshot
- **WHEN** the person restarts an already running isolated snapshot panel
- **THEN** the wrapper retains the same lease without recopying the workspace or recreating the snapshot receipt
- **AND** the front replaces its worker when its loaded files are unchanged, or the wrapper starts a fresh front when they changed

## ADDED Requirements

### Requirement: Warm panel handoff

When the front's loaded files are unchanged, the panel SHALL keep its public loopback port available during a restart and prepare a replacement without opening exclusive services. It SHALL transfer service ownership only after unconfirmed work has finished and the old worker has released its services. A failed preparation SHALL leave the old worker serving and expose the failure. If the front's loaded files changed, Restart SHALL perform a full restart so the front loads them too.

#### Scenario: Idle restart switches workers
- **WHEN** a replacement prepares successfully and the old worker becomes idle
- **THEN** the front drains admitted requests, the old worker releases services and exits, and the replacement activates from its prepared discovery before held requests resume
- **AND** the existing event stream ends and the page reconnects to the replacement

#### Scenario: Exclusive service cannot close
- **WHEN** an old service reports that it could not close
- **THEN** the replacement does not activate or create a competing service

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
