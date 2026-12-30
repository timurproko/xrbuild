## ADDED Requirements

### Requirement: A Debug test holds maintenance as a running app does
From a Debug test's preparation to its end, failure or stop, the control panel SHALL treat it as a running app on every page. The status bar SHALL keep Restart and Rebuild unavailable with the reason Stop the running app first. Update SHALL be queued, not refused, SHALL open no dialog and SHALL run by itself once the test ends.

#### Scenario: Test preparing
- **WHEN** a Debug test prepares before its app launches and the person opens More on any page
- **THEN** Restart and Rebuild are disabled with the reason Stop the running app first

#### Scenario: Update during a test
- **WHEN** a Debug test prepares or runs and the person starts Update
- **THEN** the panel accepts the press without a dialog and moves neither repository while the test runs
- **AND** when the test ends, fails or is stopped, Update runs by itself

#### Scenario: Test ends
- **WHEN** the Debug test ends, fails or is stopped
- **THEN** Restart and Rebuild become available again on every page
