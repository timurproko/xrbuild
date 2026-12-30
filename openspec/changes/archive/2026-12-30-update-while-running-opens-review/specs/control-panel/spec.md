## MODIFIED Requirements

### Requirement: Update does not overlap a run or a rebuild

The control panel SHALL refuse to start Update while desktop setup is busy, Hands capture or other runtime-file maintenance is active, or a rebuild or another update is active, and SHALL refuse a run or a rebuild while an update is active. While a host or preview is running or starting, Update SHALL open its review as usual; the review's Update press SHALL be queued, not refused, SHALL close the review and SHALL NOT open a progress dialog or an Update could not start notice.

#### Scenario: Host running

- **WHEN** a host is running and the person presses Update in its review
- **THEN** the review closes, the panel accepts the press, fetches origin at once and shows Update waiting in the status bar, with no other dialog or notice
- **AND** HEAD, index and files of the core and workspace stay as they were until the app stops
- **AND** when the app stops, checkout, dependency setup, native rebuild and the panel restart run by themselves and the next Run uses the new core

#### Scenario: Hands capture is active

- **WHEN** Hands capture is active and the person starts Update
- **THEN** the panel refuses with a conflict and asks to stop Hands first

#### Scenario: Run during an update

- **WHEN** an update is active and the person starts a run or a rebuild
- **THEN** the panel refuses with a conflict until the update finishes

### Requirement: A Debug test holds maintenance as a running app does
From a Debug test's preparation to its end, failure or stop, the control panel SHALL treat it as a running app on every page. The status bar SHALL keep Restart and Rebuild unavailable with the reason Stop the running app first. Update SHALL open its review as usual; the review's Update press SHALL be queued, not refused, SHALL close the review with no progress dialog and SHALL run by itself once the test ends.

#### Scenario: Test preparing
- **WHEN** a Debug test prepares before its app launches and the person opens More on any page
- **THEN** Restart and Rebuild are disabled with the reason Stop the running app first

#### Scenario: Update during a test
- **WHEN** a Debug test prepares or runs and the person presses Update in its review
- **THEN** the review closes and the panel accepts the press with no other dialog, and moves neither repository while the test runs
- **AND** when the test ends, fails or is stopped, Update runs by itself

#### Scenario: Test ends
- **WHEN** the Debug test ends, fails or is stopped
- **THEN** Restart and Rebuild become available again on every page
