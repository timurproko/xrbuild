## ADDED Requirements

### Requirement: Play wakes a sleeping headset before opening the app

Before opening the app, Play over the cable SHALL read the headset's power over adb without changing it. An awake or unreadable headset SHALL start as before with no added wait. A headset read as asleep or in standby SHALL be sent Meta's simulated put-on, read about once a second, and the app SHALL open once after it is awake. Run SHALL keep its ordinary starting status and show no new message. Stop while waiting SHALL open nothing.

#### Scenario: Sleeping headset

- **WHEN** a person presses Play and the headset reads as asleep, then awake
- **THEN** the app opens once, after the awake reading

#### Scenario: Awake or unreadable headset

- **WHEN** the headset reads as awake, or its power cannot be read
- **THEN** no put-on is sent and the app starts without waiting

#### Scenario: Stop while waiting

- **WHEN** a person presses Stop while Play waits for the headset
- **THEN** nothing opens and the proximity sensor is handed back

#### Scenario: XR Build Dev reload

- **WHEN** an XR Build Dev page reloads after the app opened
- **THEN** the headset is not woken again

### Requirement: The proximity sensor is handed back

Play SHALL hand the proximity sensor back to the headset once the app's page has loaded, at Stop, and after a failed start. When the headset cannot be reached then, the hand-back SHALL be sent at the next connect to the same headset or at the next panel start, never to a different headset and never clearing a hold another live panel owns.

#### Scenario: Hand-back unreachable

- **WHEN** the headset cannot be reached at Stop and a later Play connects to the same headset
- **THEN** the hand-back is sent then, and a different headset receives none

#### Scenario: Page never loads

- **WHEN** the browser accepts the launch and no page loads within 60 s
- **THEN** the sensor is handed back, no retry or fallback takes it again, and the run is otherwise untouched

### Requirement: One owner holds the sensor per headset

One owner per verified headset SHALL hold the sensor through a cross-process lock. Its record SHALL hold no serial or address, be published whole before any put-on and be read and removed only under that lock.

#### Scenario: Two panels share a headset

- **WHEN** two panels recover the same abandoned hold
- **THEN** exactly one becomes the owner and the other leaves the sensor alone
