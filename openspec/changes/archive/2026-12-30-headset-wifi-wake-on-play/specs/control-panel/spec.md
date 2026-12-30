## MODIFIED Requirements

### Requirement: Play wakes a sleeping headset before opening the app

Before opening the app, Play over the cable or Wi-Fi SHALL read the headset's power over adb without changing it. An awake or unreadable headset SHALL start as before with no added wait. A headset read as asleep or in standby SHALL be sent Meta's simulated put-on, read about once a second, and the app SHALL open once after it is awake. Run SHALL keep its ordinary starting status and show no new message. Stop while waiting SHALL open nothing.

#### Scenario: Sleeping headset

- **WHEN** a person presses Play and the headset reads as asleep, then awake
- **THEN** the app opens once, after the awake reading

#### Scenario: Sleeping headset over Wi-Fi

- **WHEN** a person presses Play with WiFi chosen and the remembered Quest answers after a wait, then reads as asleep
- **THEN** that Quest is sent the put-on and the app opens once, after the awake reading

#### Scenario: Awake or unreadable headset

- **WHEN** the headset reads as awake, or its power cannot be read
- **THEN** no put-on is sent and the app starts without waiting

#### Scenario: Stop while waiting

- **WHEN** a person presses Stop while Play waits for the headset
- **THEN** nothing opens and the proximity sensor is handed back

#### Scenario: XR Build Dev reload

- **WHEN** an XR Build Dev page reloads after the app opened
- **THEN** the headset is not woken again

## ADDED Requirements

### Requirement: Wi-Fi Play waits for its remembered Quest

With WiFi chosen, Play SHALL wait for the Quest this PC last reached over Wi-Fi while its link is offline, listed but not ready, or drops before the run holds the Quest. It SHALL try connect, the browser and XR Build Dev lookups and the first reverse mappings again about once a second until Stop, at that address and on that same Quest only. A refused authorization, any other refusal or a different Quest at the address SHALL end Play at once.

#### Scenario: Quest answers later

- **WHEN** a person presses Play while the remembered Quest is offline, and it answers later
- **THEN** Play connects to that Quest and opens the app once, keeping the XR Build Dev lane when the Quest has it

#### Scenario: Link drops during Play's first steps

- **WHEN** a package lookup or a first reverse mapping finds the link dropped
- **THEN** Play waits and tries the same Quest again rather than ending or changing lane

#### Scenario: Refusal

- **WHEN** the Quest refuses authorization, or a step fails for any other reason
- **THEN** Play ends at once with that reason and retries nothing

#### Scenario: Different Quest at the address

- **WHEN** a different Quest answers at the address Play is waiting on
- **THEN** Play ends before sending that Quest anything and asks for Play to be pressed again

#### Scenario: Another Quest on the network

- **WHEN** another Quest is ready over Wi-Fi while Play waits
- **THEN** Play does not use it

#### Scenario: Stop while the link is down

- **WHEN** a person presses Stop while Play waits for the Quest to answer
- **THEN** the run ends and nothing is sent to the Quest

#### Scenario: Link drops after the run holds the Quest

- **WHEN** the link drops after the run holds the Quest
- **THEN** the run ends as before
