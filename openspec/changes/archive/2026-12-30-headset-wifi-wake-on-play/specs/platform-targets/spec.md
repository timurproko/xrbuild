## MODIFIED Requirements

### Requirement: Headset Run offers Dev server and a connection choice

The Headset Run tab SHALL show the connection's status and let the person pick Cable or WiFi and toggle Dev server. While the selected transport is unknown the status SHALL read Refreshing; Run stays off until a usable device is confirmed, except that Run stays on for a remembered Wi-Fi Quest that is not answering. A late reply for another selection SHALL NOT activate Run or display a runtime Install offer.

#### Scenario: No Quest
- **WHEN** no authorized headset is connected over the chosen connection and, for WiFi, this PC has reached no Quest over Wi-Fi before
- **THEN** the status reads Disconnected and Run is off with the reason in its tooltip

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
