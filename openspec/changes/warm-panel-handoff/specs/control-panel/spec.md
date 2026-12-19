## MODIFIED Requirements

### Requirement: Restart keeps the page consistent

While restarting, pages SHALL preserve loaded plugin lists on refused refreshes and suppress transient request errors. A responsive snapshot preparer SHALL keep Restart waiting with its named step beyond the missing-server allowance, and only an explicit preparation failure or absence of both preparer and replacement for that allowance SHALL show a fully readable failure.

#### Scenario: Replacement swaps in
- **WHEN** a replacement panel answers
- **THEN** the page swaps once it reports ready or after a short grace, keeps its document when its served files are unchanged, and otherwise loads the same document URL fresh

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
- **THEN** the front replaces its worker while the wrapper retains the same lease without recopying the workspace or recreating the snapshot receipt

## ADDED Requirements

### Requirement: Warm panel handoff

The panel SHALL keep its public loopback port available during a restart and prepare a replacement without opening exclusive services. It SHALL transfer service ownership only after the old worker is idle and has released its services. A failed preparation SHALL leave the old worker serving and expose the failure.

#### Scenario: Idle restart switches workers
- **WHEN** a replacement prepares successfully and the old worker becomes idle
- **THEN** the front drains admitted requests, the old worker releases services and exits, and the replacement activates before held requests resume
- **AND** the existing event stream ends and the page reconnects to the replacement

#### Scenario: Exclusive service cannot close
- **WHEN** an old service reports that it could not close
- **THEN** the replacement does not activate or create a competing service

#### Scenario: Replacement preparation fails
- **WHEN** replacement discovery fails before ownership transfers
- **THEN** the old worker remains available and the restart label gives way to a readable failure notice

#### Scenario: Busy app and maintenance work
- **WHEN** an app or panel work is active during restart admission or transfer
- **THEN** existing confirmation and idle-work protections remain in force

#### Scenario: Public loopback authorization
- **WHEN** the front forwards HTTP or a WebSocket upgrade to a worker
- **THEN** the worker checks the public Host and Origin rather than the private listener's port
