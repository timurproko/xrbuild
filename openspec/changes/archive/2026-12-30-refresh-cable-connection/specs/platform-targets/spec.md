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
## MODIFIED Requirements

### Requirement: Headset Run offers Dev server and a connection choice

The Headset Run tab SHALL show the connection's status and let the person pick Cable or WiFi and toggle Dev server. While the selected transport is unknown the status SHALL read Refreshing; Run stays off until a usable device is confirmed, except that Run stays on for a remembered Wi-Fi Quest that is not answering. A late reply for another selection SHALL NOT activate Run or display a runtime Install offer.

#### Scenario: No Quest
- **WHEN** no authorized headset is connected over the chosen connection and, for WiFi, this PC has reached no Quest over Wi-Fi before
- **THEN** the status reads Disconnected and Run is off with the reason in its tooltip; on Cable the pill offers Refresh USB connection and pressing it checks again, while WiFi keeps its status reason in the pill tooltip

#### Scenario: Remembered Wi-Fi Quest not answering
- **WHEN** WiFi is chosen and the Quest this PC reached over Wi-Fi before does not answer
- **THEN** the status reads Disconnected and names the wait in its tooltip, Run stays on, and no Runtime badge or runtime Install offer shows

#### Scenario: Quest not plugged in
- **WHEN** adb is installed and no headset is plugged in
- **THEN** the Run tab shows no setup warning, only the status and Run's tooltip

#### Scenario: No adb installed
- **WHEN** Headset setup has installed no adb and its platform-tools step can install on this PC
- **THEN** the Run tab offers Install with an explanation under the Platform row and hides connection controls while the tools are missing

#### Scenario: Install adb from the Run tab
- **WHEN** the person presses Install and accepts the Android SDK licence
- **THEN** Headset setup installs platform-tools, and the panel refreshes the connection from a fresh read without a restart

#### Scenario: No adb and no installable step
- **WHEN** Headset setup has installed no adb and its platform-tools step cannot install on this PC
- **THEN** a warning under the Platform row explains the tools dependency and names where to install it

#### Scenario: USB debugging not allowed
- **WHEN** a headset on the cable lists as unauthorized
- **THEN** the warning asks to allow USB debugging in the headset, and a cable run is refused with that reason

#### Scenario: Dev server
- **WHEN** Dev server is on and the person edits the app's source
- **THEN** an in-place update reaches the existing page and a full reload requires a new entry and an admitted draw

#### Scenario: Wi-Fi
- **WHEN** the person chooses WiFi and plays with a headset available on the cable
- **THEN** the panel can enable its Wi-Fi transport and save the address for reconnecting without the cable

#### Scenario: Brief cable inventory loss
- **WHEN** a cable check temporarily fails to list a ready headset but a bounded fresh read finds one authorized headset
- **THEN** the panel does not publish an intervening Disconnected state, and Play can use the freshly confirmed cable transport

#### Scenario: Persistent cable loss
- **WHEN** fresh cable checks still find no usable headset after bounded confirmation
- **THEN** the panel reports the disconnection or diagnostic and Play cannot start from a cached device

#### Scenario: Optional runtime check is still pending
- **WHEN** the cable is confirmed but the optional development runtime check has not answered
- **THEN** the panel does not report Disconnected or offer Install based on the missing answer

#### Scenario: Cable headset confirmed asleep
- **WHEN** an authorized headset on the cable reports that it is asleep
- **THEN** the existing status pill reads Asleep in its warning tone without a wake command or a new restriction on Play

#### Scenario: Power is unknown or awake
- **WHEN** the authorized cable headset is awake or its power reading is inconclusive
- **THEN** status does not show Asleep from that reading and the connection still follows the separate cable check
