## MODIFIED Requirements

### Requirement: Warm panel handoff

When the front's loaded files are unchanged, the panel SHALL keep its public loopback port available during a restart and prepare a replacement without opening exclusive services. It SHALL transfer service ownership only after unconfirmed work has finished and the old worker has released its services. A failed preparation SHALL leave the old worker serving and expose the failure. If the front's loaded files changed, Restart SHALL perform a full restart so the front loads them too.

#### Scenario: Idle restart switches workers
- **WHEN** a replacement prepares successfully and the old worker becomes idle
- **THEN** the front drains admitted requests except unfinished host status reads held for replay after Update, the old worker releases services and exits, and the replacement activates from its prepared discovery before held requests resume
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


## ADDED Requirements

### Requirement: Prepare service-free Update restart work

A replacement worker SHALL prepare service-free Update startup reads before the old worker exits. It SHALL retain the full application component readiness check during activation, without weakening component safety or the warm panel handoff's exclusive service ownership.

#### Scenario: Prepare the replacement
- **WHEN** a replacement worker prepares for a warm restart after Update
- **THEN** it remembers the loaded core and workspace Git revisions and checks for pending workspace plugin continuation before reporting preparation complete
- **AND** it does not claim the continuation receipt or start that work during preparation

#### Scenario: Check components during activation
- **WHEN** activation selects packager or publisher modules
- **THEN** it performs the existing full application component readiness check instead of reusing preparation's result
- **AND** stale, unsafe or rebuilding component state retains its existing recovery or refusal behavior

#### Scenario: Transfer exclusive services
- **WHEN** a replacement is prepared but the old worker has not released its services and exited
- **THEN** the replacement does not create packagers, publishers, panel extensions or panel tools, start workspace plugin continuation work, or open its listener

#### Scenario: Resume work after activation
- **WHEN** a prepared workspace plugin continuation starts after the old worker exits
- **THEN** it rechecks the receipt and revisions and claims the receipt under the existing continuation rules before doing work
- **AND** a changed or already claimed receipt cannot start stale or duplicate work

### Requirement: Host status reads do not hold Update handoff

During a warm restart after Update, unfinished host status reads SHALL NOT delay transfer of the old worker's services. Other requests SHALL retain the existing warm-handoff drain and ownership rules.

#### Scenario: An old host status read is still running
- **WHEN** a warm transfer begins while an old-worker GET /api/host has not committed its response
- **THEN** the front stops that upstream read and holds the client request until a worker is selected
- **AND** it reissues the read to the selected worker and sends at most one response

#### Scenario: Transfer does not proceed
- **WHEN** the handoff returns to the old worker after holding a host status read
- **THEN** the front reissues the held read to the old worker without dropping or duplicating its response

#### Scenario: Other requests remain protected
- **WHEN** an admitted request is not an unfinished GET /api/host
- **THEN** the existing request drain and exclusive service ownership rules continue to apply

#### Scenario: A held client disconnects
- **WHEN** a client disconnects while its host status read is held for handoff
- **THEN** the front releases the held request without reissuing it or affecting the transfer
