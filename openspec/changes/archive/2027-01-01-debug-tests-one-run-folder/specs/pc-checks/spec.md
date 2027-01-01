## MODIFIED Requirements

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

#### Scenario: A timed wait names what it observes
- **WHEN** a Cable, Wi-Fi or Recovery step waits for a set time or for a reading after an answer
- **THEN** the test dialog shows the observation in progress and its length in a few words, such as `Cable: asleep, 20 s` or `Cable: unplugged, up to 20 s`, instead of `Getting the next step ready`, and the waits keep their lengths and verdicts

## ADDED Requirements

### Requirement: Recorder and Hands recording tests report each result
The Recorder photo and Hands test and the WebXR Hands recording test SHALL give each photo, take, refusal and Quest lane to the report as a reading saying whether it was stored and opened again, with its size or length and the reason it is missing. Checks that export a hand timeline SHALL report whether it was saved. The log SHALL round a take's length to 0.1 s and call the viewer's read-back samples preview samples.

#### Scenario: A photo and take that open again
- **WHEN** the Recorder photo and Hands test stores a photo and a 5.0633 s take that the viewer reads back as 48 samples
- **THEN** the log says `Hands: stored 5.1 s on desktop; opened again with 48 preview samples over 5.1 s.` and report.json holds both readings with the photo's bytes and size and the take's length

#### Scenario: A take that does not open again
- **WHEN** the Recorder cannot open a stored take again
- **THEN** its reading says stored but not opened, with the Recorder's reason, and the run is incomplete

#### Scenario: Hands not offered or refused
- **WHEN** the running app offers no Hands recording, or a Hands source refuses with a reason
- **THEN** the reading records that it was skipped or refused and why; a skipped Hands leaves the run incomplete and a refusal does not
