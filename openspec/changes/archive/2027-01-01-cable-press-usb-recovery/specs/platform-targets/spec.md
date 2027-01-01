## MODIFIED Requirements

### Requirement: Cable connection refresh

The panel SHALL freshly check Cable inventory on selection, after its own debugging-mode transitions, and on an explicit refresh. An explicit refresh SHALL coalesce concurrent requests, SHALL place a remaining miss with Windows' USB device list and SHALL recover it only when no Run, job or diagnostic test uses the debug bridge. A fresh authorized inventory, not command success, SHALL determine connection status.

#### Scenario: Cable is selected again
- **WHEN** Cable is selected after another connection
- **THEN** a fresh Cable inventory replaces cached results and older responses cannot decide the current status

#### Scenario: Disconnected Cable is refreshed
- **WHEN** the person activates the Disconnected Cable status with pointer or keyboard
- **THEN** the pill shows Refreshing in place, suppresses duplicate activation and announces the resulting status or a useful inline diagnostic

#### Scenario: Known offline USB device
- **WHEN** a fresh inventory identifies the previously confirmed headset as the sole offline USB device and no Run or device job is active
- **THEN** the panel may issue one serial-scoped host reconnect and checks inventory again before reporting the result

#### Scenario: Windows still lists the debugging interface
- **WHEN** the inventory lists no USB headset, Windows lists the headset's debugging interface as working and nothing uses the debug bridge
- **THEN** the panel restarts the host debug bridge server and reads Cable again before reporting the result

#### Scenario: Windows lost the headset that answers over Wi-Fi
- **WHEN** Windows lists the headset without its debugging interface, with a USB error or not at all, exactly one headset answers over Wi-Fi and nothing uses the debug bridge
- **THEN** the panel asks that headset to restart debugging in USB mode and reads Cable again before reporting the result

#### Scenario: No software recovery fits
- **WHEN** a miss remains with the headset missing from Windows, listed without its debugging interface, listed with a USB error, or the debug bridge in use
- **THEN** the inline diagnostic names that case and the one step a person can take in one short line

#### Scenario: Recovery cannot safely target USB
- **WHEN** USB is ambiguous, unauthorized, healthy or unconfirmed, the Windows list is unreadable, or a Run, job or diagnostic test uses the debug bridge
- **THEN** the panel does not issue a reconnect, restart the shared server or switch device mode, and it never resets Windows devices

#### Scenario: Every refresh is logged
- **WHEN** the person activates the Disconnected Cable status
- **THEN** the panel log records the inventory, the debug bridge server's version and origin, Windows' USB list, the case, the action and the result, with serials and addresses replaced

#### Scenario: Inventory is unavailable
- **WHEN** the Cable inventory cannot be read
- **THEN** the panel reports that it could not check the connection rather than claiming the headset was unplugged
