## ADDED Requirements

### Requirement: The Quest connection check records the headset link in one Debug log

Debug Tests SHALL offer a Quest connection check whose Cable, Wi-Fi and Recovery steps run in any order into one log. Each step SHALL read the Run badge's status, the adb device list and the Quest's power every 3 s, with serials and addresses replaced by labels. The check SHALL only read adb and Windows: it SHALL NOT restart the adb server, reconnect a device beyond the badge's own refresh, or change a Windows device.

#### Scenario: Cable through idle, sleep, wake, Play and unplug
- **WHEN** the Cable step runs on a plugged-in Quest that is worn, set down until dark, worn again, run by Play, unplugged and plugged back in
- **THEN** the log tags every read with its leg, and the results say whether the badge left Connected while plugged in, read Asleep while worn and awake, and whether Play over the cable was refused only after the unplug

#### Scenario: Wi-Fi Play on a sleeping Quest
- **WHEN** the Wi-Fi step presses Play over Wi-Fi on an unplugged Quest whose screen is dark
- **THEN** the log records whether Play waited for the Quest, woke it and opened the app, and keeps the wearer's answer apart

#### Scenario: A Cable miss after Wi-Fi with the cable in
- **WHEN** Cable reads Disconnected after a Wi-Fi Play in the Recovery step while the cable stays in
- **THEN** the log places the miss as the panel's, USB debugging, the adb and driver path, below adb or unknown from that moment's adb list and Windows device list before the Disconnected press, then records whether the press brought Cable back, whether Play then reaches the Quest and what Wi-Fi reads

#### Scenario: The miss does not recur
- **WHEN** Cable reads Connected after the Recovery step's Wi-Fi Play
- **THEN** the results say the miss did not recur and its cause and recovery are unverified, and say when that Play found ADB over Wi-Fi already on so the leg that can cause the miss did not run

## MODIFIED Requirements

### Requirement: One script offers every PC check

`tools/pc-checks/pc-checks.cmd` SHALL run `pc-checks.mjs` with a local Node.js and offer each check from a numbered menu. A check SHALL also be selectable by its name or menu number as an argument, with its options after it. An unknown check or option SHALL be refused with a message naming the valid choices. A check marked Debug-only SHALL keep its number but SHALL NOT be offered or accepted by the script.

#### Scenario: Check picked by number with an option

- **WHEN** a person runs `pc-checks.cmd 2 --app Launcher`
- **THEN** the delay check runs with the app named `Launcher`

#### Scenario: Unknown check

- **WHEN** a person types `99` at the menu
- **THEN** the script lists every available check and asks again, running nothing

#### Scenario: Option that does not fit the check

- **WHEN** a person runs `pc-checks.cmd hands --render 60 --tracking 30 --step 10`
- **THEN** the script refuses, saying those options belong to the sync check

#### Scenario: Debug-only check

- **WHEN** a person runs `pc-checks.cmd connection` or types its number
- **THEN** the script refuses it as an unknown check and its message names only the checks it offers
