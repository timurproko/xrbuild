## ADDED Requirements

### Requirement: Cable connection refresh

The panel SHALL freshly check Cable inventory on selection, after its own debugging-mode transitions, and on an explicit refresh. An explicit refresh SHALL coalesce concurrent requests and SHALL only reconnect an identified previously confirmed offline USB headset when no Run or device job is active. A fresh authorized inventory, not command success, SHALL determine connection status.

#### Scenario: Cable is selected again
- **WHEN** Cable is selected after another connection
- **THEN** a fresh Cable inventory replaces cached results and older responses cannot decide the current status

#### Scenario: Disconnected Cable is refreshed
- **WHEN** the person activates the Disconnected Cable status with pointer or keyboard
- **THEN** the pill shows Refreshing in place, suppresses duplicate activation and announces the resulting status or a useful inline diagnostic

#### Scenario: Known offline USB device
- **WHEN** a fresh inventory identifies the previously confirmed headset as the sole offline USB device and no Run or device job is active
- **THEN** the panel may issue one serial-scoped host reconnect and checks inventory again before reporting the result

#### Scenario: Recovery cannot safely target USB
- **WHEN** USB is absent, ambiguous, unauthorized, healthy, unconfirmed or in active use
- **THEN** the panel does not issue a reconnect, restart the shared server, switch device mode or reset Windows devices

#### Scenario: Inventory is unavailable
- **WHEN** the Cable inventory cannot be read
- **THEN** the panel reports that it could not check the connection rather than claiming the headset was unplugged
