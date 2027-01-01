## MODIFIED Requirements

### Requirement: The Quest connection check records the headset link in one Debug log

Debug Tests SHALL offer Quest connection as two tests, each into one log: Quest connection by cable with its Cable step, and Quest connection over Wi-Fi with its Cable after Wi-Fi and Wi-Fi steps, in that order or alone. The panel SHALL sleep, wake and read the Quest over adb itself, and SHALL NOT restart the adb server, reconnect a device beyond the badge's own refresh, or change a Windows device.

#### Scenario: Reads, sleep and wake
- **WHEN** a step runs
- **THEN** it reads the Run badge's status, the adb device list and the Quest's power every 3 s with serials and addresses replaced by labels; the panel waits up to 60 s for the Quest's own sleep before the sleep keyevent, and wakes it with the wake keyevent, then Meta's put-on broadcast with the sensor handed back, using the power button only as a fallback

#### Scenario: Four actions in All steps
- **WHEN** All steps of both Quest connection tests runs
- **THEN** the person acts four times: the Cable look in Quest connection by cable, then the unplug, the Wi-Fi look and the replug in Quest connection over Wi-Fi

#### Scenario: Only the Wi-Fi test needs Wi-Fi to the Quest
- **WHEN** Prerequisites lists the rows of a Quest connection test
- **THEN** Quest connection over Wi-Fi lists Wi-Fi to the Quest and Quest connection by cable does not

#### Scenario: Cable through idle, sleep, wake and Play
- **WHEN** the Cable step runs on a plugged-in Quest that remains off the head
- **THEN** the log tags every read with its leg, the panel sleeps and wakes the Quest, and the results say whether the badge left Connected while plugged in, read Asleep when power reported awake, and what slept and woke the Quest

#### Scenario: The Cable look
- **WHEN** Cable Play reaches the Quest and the Quest sleeps
- **THEN** the person puts the headset on and answers one Yes or No, and the log says from the panel whether the app drew and whether Enter was asked

#### Scenario: Unplug and replug are read
- **WHEN** the Wi-Fi step asks for the unplug or the replug
- **THEN** the step moves on by itself when adb shows Cable Disconnected or Connected, and asks Yes or No only when adb cannot be read

#### Scenario: Wi-Fi Play on a sleeping Quest
- **WHEN** the Wi-Fi step presses Play over Wi-Fi on an unplugged, sleeping Quest
- **THEN** the log records whether Play waited, woke the Quest and opened the app; the app then stays unworn for 30 s with the run phase, frame lease and power read every second before the person's look is asked

#### Scenario: A Cable miss after Wi-Fi with the cable in
- **WHEN** Cable reads Disconnected after a Wi-Fi Play in the Cable after Wi-Fi step while the cable stays in
- **THEN** the log places the miss before the Disconnected press, then records whether the press brought Cable back and whether Play then reaches the Quest

#### Scenario: The miss does not recur
- **WHEN** Cable reads Connected after the Cable after Wi-Fi step's Wi-Fi Play
- **THEN** the results say the miss did not recur and its cause and recovery are unverified

#### Scenario: A timed wait names what it observes
- **WHEN** a step waits for a set time or for a reading
- **THEN** the dialog shows the observation in progress in a few words with its time counting down, says nothing is needed from the person, and offers no buttons

### Requirement: Debug Tests take at most five minutes from Play

Each Debug Test's All steps SHALL take at most five minutes from Play to its result with its Prerequisites ready, and its declared waits SHALL add up to at most five minutes. A test still over the limit SHALL be listed with the split that brings it under, and SHALL leave the list once it fits. A split test SHALL run only its own steps of the test it came from, with that test's runner and Prerequisites.

#### Scenario: A longer wait
- **WHEN** a test's declared waits add up to more than five minutes and it is not listed with its split
- **THEN** the pc-checks tests fail and name the test and its waits

#### Scenario: A listed test fits
- **WHEN** a test listed as over the limit expects five minutes or less
- **THEN** the pc-checks tests fail and say to take it off the list

#### Scenario: A test is split
- **WHEN** a test over the limit is split
- **THEN** its tests together run each of its steps once in its order, its first test keeps its id, number and saved results, the others take new numbers and are listed beside it, and All steps of each runs only that test's steps
