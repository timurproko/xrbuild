# Spec delta

## MODIFIED Requirements

### Requirement: Headset Run offers Dev server and a connection choice

The Headset Run tab SHALL show the connection's status and let the person pick Cable or Wi-Fi and toggle Dev server. While the selected transport's status is read, the connection dropdown SHALL show a spinner for its chevron and no status pill; Run stays off until a usable device is confirmed, except that Run stays on for a remembered Wi-Fi Quest that is not answering. A late reply for another selection SHALL NOT activate Run or display a runtime Install offer.

#### Scenario: No Quest
- **WHEN** no authorized headset is connected over the chosen connection and, for Wi-Fi, this PC has reached no Quest over Wi-Fi before
- **THEN** the status reads Disconnected and Run is off with the reason in its tooltip; on Cable the pill offers Refresh USB connection and pressing it checks again, while Wi-Fi keeps its status reason in the pill tooltip

#### Scenario: Remembered Wi-Fi Quest not answering
- **WHEN** Wi-Fi is chosen and the Quest this PC reached over Wi-Fi before does not answer
- **THEN** the status reads Disconnected and names the wait in its tooltip, Run stays on, and no Runtime badge or runtime Install offer shows

#### Scenario: Quest not plugged in
- **WHEN** adb is installed and no headset is plugged in
- **THEN** the Run tab shows no setup warning, only the status and Run's tooltip

#### Scenario: A switch between Cable and Wi-Fi
- **WHEN** the person opens the Run tab with Headset chosen, chooses Headset, or switches between Cable and Wi-Fi
- **THEN** the connection dropdown shows a spinner in place of its chevron and reports itself busy, screen readers hear Refreshing, nothing shows beside Platform, and the status pill appears once the read ends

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
- **WHEN** the person chooses Wi-Fi and plays with a headset available on the cable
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
