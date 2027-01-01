## MODIFIED Requirements

### Requirement: The Quest connection check records the headset link in one Debug log

Debug Tests SHALL offer a Quest connection check whose Cable, Wi-Fi and Recovery steps run in any order into one log. Each step SHALL read the Run badge's status, the adb device list and the Quest's power every 3 s, with serials and addresses replaced by labels. The check SHALL only read adb and Windows: it SHALL NOT restart the adb server, reconnect a device beyond the badge's own refresh, or change a Windows device.

#### Scenario: Cable through idle, sleep, wake, Play and unplug
- **WHEN** the Cable step runs on a plugged-in Quest that remains off the head through idle, sleep, wake and Play, unplugged and plugged back in
- **THEN** the log tags every read with its leg, and the results say whether the badge left Connected while plugged in, read Asleep when power independently reported awake, and whether Play over the cable was refused only after the unplug

#### Scenario: The app draws after the unworn Cable hold
- **WHEN** Cable Play reaches the Quest and it remains off-head for ten seconds
- **THEN** the wearer puts it on once, and the log says whether the app drew and whether Enter was needed, without claiming continuous off-head frames

#### Scenario: Wi-Fi Play on a sleeping Quest
- **WHEN** the Wi-Fi step presses Play over Wi-Fi on an unplugged Quest whose screen is dark
- **THEN** the log records whether Play waited for the Quest, woke it and opened the app, and asks for the one wearer observation after a fresh draw when the Cable step did not already use it

#### Scenario: A Cable miss after Wi-Fi with the cable in
- **WHEN** Cable reads Disconnected after a Wi-Fi Play in the Recovery step while the cable stays in
- **THEN** the log places the miss as the panel's, USB debugging, the adb and driver path, below adb or unknown from that moment's adb list and Windows device list before the Disconnected press, then records whether the press brought Cable back, whether Play then reaches the Quest and what Wi-Fi reads

#### Scenario: The miss does not recur
- **WHEN** Cable reads Connected after the Recovery step's Wi-Fi Play
- **THEN** the results say the miss did not recur and its cause and recovery are unverified, and say when that Play found ADB over Wi-Fi already on so the leg that can cause the miss did not run

#### Scenario: A timed wait names what it observes
- **WHEN** a Cable, Wi-Fi or Recovery step waits for a set time or for a reading after an answer
- **THEN** the test dialog shows the observation in progress in a few words, such as `Cable: asleep` or `Cable: unplugged`, instead of `Getting the next step ready`, with its time counting down beside it as `0:20 left` or `0:20 at most`, and the waits keep their lengths and verdicts

## ADDED Requirements

### Requirement: Debug Test waits count down from the engine's deadline
Every timed wait of a Debug Test SHALL give the panel its deadline, whether it can end sooner, and what the step does once the time is up, through the one shared wait helper. The test window SHALL count the time left down each second as m:ss from that deadline, keeping its width and not spoken each second. A wait with no known limit SHALL show no count.

#### Scenario: A wait that runs its full time
- **WHEN** a step holds for 20 s
- **THEN** the window shows `0:20 left` and counts down each second, and at zero shows what the step does next instead of `0:00`

#### Scenario: A wait that ends sooner
- **WHEN** a step waits up to 20 s for a reading and the reading comes after 5 s
- **THEN** the window shows `0:20 at most` counting down, and the count goes as the reading comes

#### Scenario: A window opened late
- **WHEN** the test window is closed and opened again, or the page draws late, during a wait
- **THEN** the count shows the time left to the engine's deadline

### Requirement: A Debug Test's step count never passes its total
Each line a Debug Test logs as `Step N of M` SHALL have N at most M in every test and its steps. A relaunch that repeats steps SHALL raise the total rather than pass it.

#### Scenario: A full Headset stereo photos run
- **WHEN** Headset stereo photos runs all its steps
- **THEN** every step line counts against one total and the last reads `Step 13 of 13: results`

### Requirement: Debug Test findings name their step
A Debug Test SHALL give each broken result and each reading that is not valid the step it belongs to, or none when it belongs to no step, so the run saves each step's own outcome.

#### Scenario: Steps that failed in the middle
- **WHEN** App launch finds faults in steps 3 and 4 and none in step 5
- **THEN** the run fails and its saved steps read 3 and 4 failed and 5 done

#### Scenario: A reading no step takes
- **WHEN** a Headset VR and MR run ends with no frame times
- **THEN** the run is incomplete with a reason that starts `Frame times missing` and each step that did its part is done
